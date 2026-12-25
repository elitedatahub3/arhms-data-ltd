/**
 * BundlePortal's MTN routes and the admin's route setting.
 *
 * Kept apart from lib/bundleportal-service.ts because it is pure (no env, no fetch):
 * the MTN gate, the number-check routes and their tests can import it without pulling
 * in the supplier client.
 *
 * The setting lives in admin_settings.fulfillment_settings.bundleportal_mtn_route:
 *   • 'auto' (default) — orders try mtn_3 → mtn_2 → mtn, and Server 2 accepts a number
 *     approved on ANY of the three routes.
 *   • 'mtn' | 'mtn_2' | 'mtn_3' — orders go on that route, and Server 2 checks only it.
 */

export const MTN_ROUTES = ['mtn', 'mtn_2', 'mtn_3'] as const
export type MtnRoute = typeof MTN_ROUTES[number]

export const MTN_ROUTE_SETTINGS = ['auto', ...MTN_ROUTES] as const
export type MtnRouteSetting = typeof MTN_ROUTE_SETTINGS[number]

/** Order Auto tries the routes in — the first one that approves the number wins. */
export const AUTO_ROUTE_ORDER: readonly MtnRoute[] = ['mtn_3', 'mtn_2', 'mtn']

/** The saved route setting, or `auto` when it is missing or unrecognised. */
export function parseMtnRoute(value: unknown): MtnRouteSetting {
    return (MTN_ROUTE_SETTINGS as readonly string[]).includes(value as string) ? value as MtnRouteSetting : 'auto'
}

/** The routes Server 2 asks verify_number on, for a given setting. */
export function routesToVerify(setting: MtnRouteSetting): readonly MtnRoute[] {
    return setting === 'auto' ? AUTO_ROUTE_ORDER : [setting]
}

const ROUTE_SETTING_TTL_MS = 60 * 1000
let routeSettingCache: { value: MtnRouteSetting; expiresAt: number } | null = null

/** Test/ops hook — drops the memo so a route change applies immediately. */
export function clearMtnRouteSettingCache() {
    routeSettingCache = null
}

/**
 * Read the saved route setting (memoized for a minute, like the gate's own settings).
 * Any read failure means 'auto' and is not cached.
 */
export async function loadMtnRouteSetting(supabase: any): Promise<MtnRouteSetting> {
    if (routeSettingCache && routeSettingCache.expiresAt > Date.now()) return routeSettingCache.value
    try {
        const { data, error } = await supabase
            .from('admin_settings')
            .select('key, value')
            .in('key', ['fulfillment_settings'])
        if (error) throw error
        const raw = (data || []).find((r: any) => r.key === 'fulfillment_settings')?.value
        const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw
        const value = parseMtnRoute(parsed?.bundleportal_mtn_route)
        routeSettingCache = { value, expiresAt: Date.now() + ROUTE_SETTING_TTL_MS }
        return value
    } catch (error: any) {
        console.error('[BundlePortal] Route setting read failed, using auto:', error?.message)
        return 'auto'
    }
}
