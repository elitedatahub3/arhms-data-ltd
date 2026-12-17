import { NextRequest } from 'next/server'
import {
    validateApiKey, isApiError, apiSuccessV2, apiError,
    logApiRequest, getClientIp, enforceRateLimit,
} from '@/lib/api-auth'
import { BUNDLE_NETWORKS, isBundleNetwork, type BundleNetwork } from '@/lib/kingflexy-bundles-service'
import { BUNDLE_NETWORK_LABEL, getPricedCatalog } from '@/lib/bundle-order-intent'
import { BUNDLES_API_CLOSED_MESSAGE, BUNDLES_API_PRICING, loadBundleApiContext } from '@/lib/bundle-api'
import { commissionSharePercent } from '@/lib/commission-earning'

/**
 * Standard Bundles catalogue at face value. Commission Services key, like bills.
 *
 * The only way for a partner to learn a `bundle_key`. Keys are opaque and can
 * change when an admin switches a network's provider, so integrators must read
 * them from here rather than store or build them. Never exposes our cost or which
 * provider fulfils the network.
 */
const ENDPOINT = '/api/v2/bundles/catalog'

export async function GET(request: NextRequest) {
    const startTime = Date.now()
    const ip = getClientIp(request)

    const auth = await validateApiKey(request, { version: 'v2', kind: 'commission' })
    if (isApiError(auth)) {
        logApiRequest({ apiKeyId: null, userId: null, endpoint: ENDPOINT, method: 'GET', statusCode: (auth as any).status, responseTimeMs: Date.now() - startTime, ip, errorMessage: 'Auth failed' })
        return auth
    }

    const limited = await enforceRateLimit(auth, 'billers')
    if (limited) return limited

    const { userId, apiKeyId, supabase } = auth
    const log = (statusCode: number, errorMessage?: string) =>
        logApiRequest({ apiKeyId, userId, endpoint: ENDPOINT, method: 'GET', statusCode, responseTimeMs: Date.now() - startTime, ip, errorMessage })

    const filter = new URL(request.url).searchParams.get('network')
    if (filter && !isBundleNetwork(filter)) {
        log(400, 'Invalid network')
        return apiError(400, `Invalid network. Must be one of: ${BUNDLE_NETWORKS.join(', ')}`)
    }

    const ctx = await loadBundleApiContext(supabase)
    if (!ctx.open) {
        log(503, 'Bundles API closed')
        return apiError(503, BUNDLES_API_CLOSED_MESSAGE)
    }

    const networks: BundleNetwork[] = filter ? [filter as BundleNetwork] : [...BUNDLE_NETWORKS]
    const [results, sharePercent] = await Promise.all([
        Promise.all(networks.map(n => getPricedCatalog(n, BUNDLES_API_PRICING, ctx.settings))),
        commissionSharePercent(supabase),
    ])

    const failed = results.find(r => !r.ok)
    if (failed && networks.length === 1) {
        log(failed.status || 502, failed.error)
        return apiError(failed.status || 502, 'The bundle catalogue could not be loaded. Please retry shortly.')
    }

    const out = results.map((r, i) => {
        const network = networks[i]
        if (!r.ok || !r.catalog) {
            // One provider down must not hide the other networks.
            return { network, network_label: BUNDLE_NETWORK_LABEL[network], available: false, bundles: [] }
        }
        return {
            network,
            network_label: BUNDLE_NETWORK_LABEL[network],
            available: r.catalog.available,
            bundles: r.catalog.bundles.map(b => ({
                bundle_key:   b.key,
                size:         b.size,
                plan:         b.plan,
                family:       b.family,
                family_label: b.familyLabel,
                validity:     b.validity,
                price:        b.price,
            })),
        }
    })

    log(200)
    return apiSuccessV2({
        currency: 'GHS',
        // Your cut of what the provider pays us on each completed order, credited to
        // your commission wallet. Not a percentage of the price.
        commission_share_percent: sharePercent,
        networks: out,
    })
}
