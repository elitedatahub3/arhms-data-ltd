/**
 * MTN registration gate — which admin_settings keys switch it on, per surface.
 *
 * Kept apart from lib/mtn-registration-gate.ts because it is pure: the admin page
 * imports it in the browser, and the gate module pulls in the supplier client.
 */

/**
 * Which toggle governs a call. 'shop' is the reseller storefronts; 'site' is the main
 * site — the dashboard purchase routes and USSD, which sells the main catalogue; 'api'
 * is the developer API's data endpoints (v1 and v2, single and bulk).
 */
export type GateSurface = 'shop' | 'site' | 'api'

/** One admin_settings key per surface. The admin fulfillment page writes these. */
export const MTN_GATE_KEYS: Record<GateSurface, string> = {
    shop: 'mtn_registration_gate_shop_enabled',
    site: 'mtn_registration_gate_site_enabled',
    api: 'mtn_registration_gate_api_enabled',
}

/**
 * The single switch that predates the split. Read only as a fallback for a surface
 * whose own key has never been written, so deploying the split changes nothing until
 * an admin flips one of the new toggles. Never for 'api': the API was ungated when the
 * legacy key was in use, and must stay so until its own switch is turned on.
 */
export const LEGACY_MTN_GATE_KEY = 'mtn_registration_gate_enabled'

/**
 * Which servers may approve a number. A number passes if ANY switched-on server
 * approves it. Server 1 = Agent Portal, Server 2 = BundlePortal, Server 3 = Kuntanii.
 */
export type GateServer = 'server1' | 'server2' | 'server3'
export type GateServers = Record<GateServer, boolean>

export const MTN_GATE_SERVER_KEYS: Record<GateServer, string> = {
    server1: 'mtn_gate_server1_enabled',
    server2: 'mtn_gate_server2_enabled',
    server3: 'mtn_gate_server3_enabled',
}

/** What an absent row means — the servers the gate used before these switches existed. */
export const DEFAULT_GATE_SERVERS: GateServers = { server1: true, server2: true, server3: false }

/** Every key a gate decision can depend on, for callers that batch their reads. */
export const ALL_MTN_GATE_KEYS = [
    MTN_GATE_KEYS.shop, MTN_GATE_KEYS.site, MTN_GATE_KEYS.api, LEGACY_MTN_GATE_KEY,
    MTN_GATE_SERVER_KEYS.server1, MTN_GATE_SERVER_KEYS.server2, MTN_GATE_SERVER_KEYS.server3,
]

/** The server switches from raw admin_settings values. An absent row keeps its default. */
export function resolveGateServers(raw: Record<string, unknown>): GateServers {
    const read = (server: GateServer) => {
        const v = raw[MTN_GATE_SERVER_KEYS[server]]
        return v === undefined || v === null ? DEFAULT_GATE_SERVERS[server] : String(v) === 'true'
    }
    return { server1: read('server1'), server2: read('server2'), server3: read('server3') }
}

/**
 * Resolution from raw admin_settings values. Shared by the gate, the USSD route (which
 * reads its settings in its own batched query) and the admin page, so none of them can
 * disagree about whether a surface is gated. An absent row falls back to the legacy
 * key (except for 'api', which is off); a present row — even 'false' — is final.
 */
export function resolveGateEnabled(raw: Record<string, unknown>, surface: GateSurface): boolean {
    const own = raw[MTN_GATE_KEYS[surface]]
    const absent = own === undefined || own === null
    if (absent && surface === 'api') return false
    const value = absent ? raw[LEGACY_MTN_GATE_KEY] : own
    return String(value) === 'true'
}
