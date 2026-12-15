/**
 * What every /api/v2/bundles/* route needs before it can answer: the bundle
 * settings, whether the API surface is open, and the caller's price tier.
 *
 * Validation, pricing and dispatch are NOT here. They stay in
 * lib/bundle-order-intent.ts so the API charges exactly what the dashboard,
 * MoMo and storefront channels charge for the same bundle.
 */
import { resolveBundleTier, type BundlePriceTier } from '@/lib/bundle-pricing'
import { isBundlesApiOpen, loadBundleSettings, type BundleSettings } from '@/lib/bundle-order-intent'

export const BUNDLES_API_CLOSED_MESSAGE = 'Standard Bundles are not available on the API right now.'

export interface BundleApiContext {
    open: boolean
    settings: BundleSettings
    tier: BundlePriceTier
    userRow: any
}

export async function loadBundleApiContext(supabase: any, userId: string): Promise<BundleApiContext> {
    const [settings, userResult] = await Promise.all([
        loadBundleSettings(supabase),
        // '*' so this keeps working whether or not is_api_user has reached the database.
        supabase.from('users').select('*').eq('id', userId).single(),
    ])
    const userRow = userResult?.data ?? null
    return {
        open: isBundlesApiOpen(settings),
        settings,
        // validateApiKey only admits API users (and admins) with a standard key, so
        // this is the `api` markup for every partner.
        tier: resolveBundleTier(userRow),
        userRow,
    }
}
