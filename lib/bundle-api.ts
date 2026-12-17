/**
 * What every /api/v2/bundles/* route needs before it can answer: the bundle
 * settings and whether the API surface is open.
 *
 * Standard Bundles on the API are a Commission Services product, like bills: sold
 * at face value (pricing 'commission' in lib/bundle-order-intent.ts) and paying the
 * partner a share of the provider's commission when the order completes
 * (creditBundleCommissionForOrder in lib/commission-earning.ts).
 *
 * Validation, pricing and dispatch are NOT here. They stay in
 * lib/bundle-order-intent.ts, shared with every other channel.
 */
import { isBundlesApiOpen, loadBundleSettings, type BundleSettings } from '@/lib/bundle-order-intent'

export const BUNDLES_API_CLOSED_MESSAGE = 'Standard Bundles are not available on the API right now.'

/** The price every API bundle order is charged at. */
export const BUNDLES_API_PRICING = 'commission' as const

export interface BundleApiContext {
    open: boolean
    settings: BundleSettings
}

export async function loadBundleApiContext(supabase: any): Promise<BundleApiContext> {
    const settings = await loadBundleSettings(supabase)
    return { open: isBundlesApiOpen(settings), settings }
}
