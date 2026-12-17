/**
 * Pays a Commission Services partner their share of a completed bill payment.
 *
 * The share is a percentage of what the PROVIDER (KingFlexy) paid us on that order,
 * not of the bill.
 * That is what `commission_share_percent` means in the API response, and it has a
 * useful property the bill-percentage model did not: a share of the commission can
 * never exceed the commission, so there is no ceiling to configure and no way to pay
 * out more than was earned.
 *
 * This is the only place commission money is created, so it hangs off
 * finalizeUtilityOrder — already the single choke point for order state, reached by
 * the dispatcher, the Hubtel callback and an admin pressing a button in /admin.
 * All three earn identically without knowing this file exists.
 *
 * The hard part is paying exactly once, because those three can race: a callback can
 * land while the reconciliation cron is mid-sweep over the same order. So the ROW is
 * the mutex, not a flag read off a snapshot we were handed — see the claim below. It
 * is the same latch utility_orders.payment_status uses for refunds.
 */
import { createServerClient } from '@/lib/supabase'

type Supabase = ReturnType<typeof createServerClient>

function round2(n: number): number {
    return Math.round((n + Number.EPSILON) * 100) / 100
}

/**
 * The partner's cut, as a percentage. Admin-configurable, and returned to the caller
 * on POST /pay so they can show it before the order settles.
 */
export async function commissionSharePercent(supabase?: Supabase): Promise<number> {
    const db = (supabase || createServerClient()) as any
    try {
        const { data } = await db
            .from('admin_settings')
            .select('value')
            .eq('key', 'commission_share_percent')
            .maybeSingle()

        const pct = parseFloat((data as any)?.value ?? '')
        return Number.isFinite(pct) && pct >= 0 ? pct : 0
    } catch {
        return 0
    }
}

export interface CreditCommissionParams {
    orderId: string
    supabase?: Supabase
}

/**
 * Never throws and never returns a failure the caller must handle: an order that
 * settled correctly must not be reported as failed because a commission credit hit a
 * problem. Anything that goes wrong is logged and left for a retry — the latch is
 * unwound so the next attempt can claim it.
 */
export async function creditCommissionForOrder(params: CreditCommissionParams): Promise<void> {
    const { orderId } = params
    const supabase = (params.supabase || createServerClient()) as any

    try {
        if (!orderId) return

        // Re-read rather than accept a caller's snapshot. finalizeUtilityOrder is
        // routinely handed an `existingOrder` captured BEFORE the provider's
        // commission figure was written — the Hubtel callback updates the row and
        // then passes the pre-update copy. Reading the commission off that stale copy
        // would find null on every first callback and pay nothing.
        const { data: order } = await supabase
            .from('utility_orders')
            .select('*')
            .eq('id', orderId)
            .maybeSingle()

        if (!order?.id || !order?.user_id) return

        // Only orders placed through a COMMISSION key earn. A dashboard order, a
        // storefront order, or one placed with a standard data key pays nobody.
        if (!order.api_key_id) return
        if (order.commission_credited_at) return

        const { data: keyRow } = await supabase
            .from('api_keys')
            .select('kind')
            .eq('id', order.api_key_id)
            .maybeSingle()

        if (!keyRow || keyRow.kind !== 'commission') return

        const pct = await commissionSharePercent(supabase)
        if (pct <= 0) return

        // What Hubtel actually paid us. Absent means we do not yet know — the
        // callback may still be in flight — and paying a share of an unknown number
        // is guesswork. Returning WITHOUT claiming the latch is the important part:
        // it leaves the order creditable when the figure does arrive.
        const providerCommission = Number(order.commission)
        if (!Number.isFinite(providerCommission) || providerCommission <= 0) {
            console.warn(`[Commission] ${order.reference_code}: no provider commission recorded yet — not crediting.`)
            return
        }

        const share = round2(providerCommission * (pct / 100))
        if (share <= 0) return

        // ── Claim, then credit ────────────────────────────────────────────────
        const { data: claim } = await supabase
            .from('utility_orders')
            .update({ commission_credited_at: new Date().toISOString() })
            .eq('id', orderId)
            .is('commission_credited_at', null)
            .select('id')
            .maybeSingle()

        // No row back means another caller already paid this order.
        if (!claim) return

        const { error: creditError } = await supabase.rpc('credit_commission_wallet_balance', {
            p_user_id: order.user_id,
            p_amount: share,
        })

        if (creditError) {
            // No money moved, so the claim has to go back or the order reads as paid
            // while the partner is still owed.
            console.error('[Commission] CRITICAL: credit failed for', order.reference_code, creditError)
            await supabase
                .from('utility_orders')
                .update({ commission_credited_at: null })
                .eq('id', orderId)
                .then(() => {}, () => {})
            return
        }

        // ── Ledger row ────────────────────────────────────────────────────────
        // Worth having, but it must never take down a credit that succeeded.
        try {
            const { data: wallet } = await supabase
                .from('commission_wallets')
                .select('id')
                .eq('owner_id', order.user_id)
                .maybeSingle()

            if (wallet?.id) {
                await supabase.from('commission_transactions').insert({
                    wallet_id:   wallet.id,
                    user_id:     order.user_id,
                    source:      'utility',
                    order_id:    order.id,
                    amount:      share,
                    description: `Commission on ${order.service} bill GHS ${Number(order.bill_amount).toFixed(2)}`,
                    reference:   order.reference_code ?? null,
                })
            }
        } catch (e) {
            console.error('[Commission] Ledger row failed (non-fatal):', e)
        }
    } catch (e) {
        console.error('[Commission] Unexpected error:', e)
    }
}

/**
 * What a completed order actually paid the partner, for GET /utilities/orders and
 * GET /bundles/orders. Null until the order completes and the credit lands.
 */
export async function commissionEarnedFor(
    orderId: string,
    supabase?: Supabase,
    source: 'utility' | 'bundle' = 'utility'
): Promise<number | null> {
    const db = (supabase || createServerClient()) as any
    try {
        const { data } = await db
            .from('commission_transactions')
            .select('amount')
            .eq('source', source)
            .eq('order_id', orderId)
            .maybeSingle()

        return data ? Number((data as any).amount) : null
    } catch {
        return null
    }
}

/**
 * What we earned on a completed Standard Bundle order sold at face value through
 * the Commission API, or null if we do not know it yet.
 *
 *  - Datagod sells to us below face value, so markup_amount (face − our cost) IS
 *    the commission, known the moment the order is priced.
 *  - KingFlexy sells at face value (markup 0) and reports its commission when the
 *    order completes, stored in kf_commission. Null there means not reported yet.
 *
 * A multi-part (Special) bundle that was only partly delivered refunded part of the
 * price, so only the delivered share earns.
 */
function bundleProviderCommission(order: any): number | null {
    const markup = Number(order.markup_amount) || 0
    const kf = order.kf_commission == null ? null : Number(order.kf_commission)
    const isKingFlexy = !order.provider || order.provider === 'kingflexy'
    if (isKingFlexy && (kf == null || !Number.isFinite(kf))) return null

    const gross = markup + (Number.isFinite(kf) ? (kf as number) : 0)
    const total = Number(order.total_paid) || 0
    const refunded = Number(order.refunded_amount) || 0
    if (total <= 0) return 0
    const delivered = Math.max(0, Math.min(1, (total - refunded) / total))
    return round2(gross * delivered)
}

/**
 * Pays a Commission Services partner their share of a completed Standard Bundle
 * order. Same contract as creditCommissionForOrder: never throws, pays once (the
 * bundle_orders.commission_credited_at claim is the mutex), and leaves the order
 * creditable when the provider's figure is not in yet.
 *
 * Called from finalizeBundleOrder on every completed settle, and retried by
 * retryUncreditedBundleCommissions from the bundle sync crons.
 */
export async function creditBundleCommissionForOrder(params: CreditCommissionParams): Promise<void> {
    const { orderId } = params
    const supabase = (params.supabase || createServerClient()) as any

    try {
        if (!orderId) return

        const { data: order } = await supabase
            .from('bundle_orders')
            .select('*')
            .eq('id', orderId)
            .maybeSingle()

        if (!order?.id || !order?.user_id) return
        if (order.status !== 'completed') return
        // Only orders placed through the Commission API, at face value, earn.
        if (!order.api_key_id || order.price_tier !== 'commission') return
        if (order.commission_credited_at) return

        const { data: keyRow } = await supabase
            .from('api_keys')
            .select('kind')
            .eq('id', order.api_key_id)
            .maybeSingle()
        if (!keyRow || keyRow.kind !== 'commission') return

        const pct = await commissionSharePercent(supabase)
        if (pct <= 0) return

        const providerCommission = bundleProviderCommission(order)
        if (providerCommission == null) {
            console.warn(`[Commission] ${order.reference_code}: no provider commission recorded yet — not crediting.`)
            return
        }
        const share = round2(providerCommission * (pct / 100))
        if (share <= 0) {
            // Known and nothing due (e.g. KingFlexy reported 0). Close the latch so
            // the retry sweep stops picking this order up.
            await supabase
                .from('bundle_orders')
                .update({ commission_credited_at: new Date().toISOString(), commission_earned: 0 })
                .eq('id', orderId)
                .is('commission_credited_at', null)
                .then(() => {}, () => {})
            return
        }

        // ── Claim, then credit ────────────────────────────────────────────────
        // commission_earned rides on the claim, so the row always says what was paid.
        const { data: claim } = await supabase
            .from('bundle_orders')
            .update({ commission_credited_at: new Date().toISOString(), commission_earned: share })
            .eq('id', orderId)
            .is('commission_credited_at', null)
            .select('id')
            .maybeSingle()
        if (!claim) return

        const { error: creditError } = await supabase.rpc('credit_commission_wallet_balance', {
            p_user_id: order.user_id,
            p_amount: share,
        })
        if (creditError) {
            console.error('[Commission] CRITICAL: bundle credit failed for', order.reference_code, creditError)
            await supabase
                .from('bundle_orders')
                .update({ commission_credited_at: null, commission_earned: null })
                .eq('id', orderId)
                .then(() => {}, () => {})
            return
        }

        // ── Ledger row ────────────────────────────────────────────────────────
        // 'bundle' needs migration 20261216000000 (source CHECK). Without it this
        // insert fails, but the credit above already landed and stays.
        try {
            const { data: wallet } = await supabase
                .from('commission_wallets')
                .select('id')
                .eq('owner_id', order.user_id)
                .maybeSingle()

            if (wallet?.id) {
                const { error: ledgerError } = await supabase.from('commission_transactions').insert({
                    wallet_id:   wallet.id,
                    user_id:     order.user_id,
                    source:      'bundle',
                    order_id:    order.id,
                    amount:      share,
                    description: `Commission on ${order.network} ${order.bundle_label} bundle to ${order.beneficiary_phone}`,
                    reference:   order.reference_code ?? null,
                })
                if (ledgerError) console.error('[Commission] Bundle ledger row failed (non-fatal):', ledgerError.message)
            }
        } catch (e) {
            console.error('[Commission] Bundle ledger row failed (non-fatal):', e)
        }
    } catch (e) {
        console.error('[Commission] Unexpected bundle error:', e)
    }
}

/**
 * Catches bundle commissions a settle could not pay at the time: a credit RPC that
 * failed, or a completion that ran before this code shipped. Bounded so it stays a
 * cheap add-on to the sync crons.
 */
export async function retryUncreditedBundleCommissions(supabase?: Supabase): Promise<number> {
    const db = (supabase || createServerClient()) as any
    try {
        const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()
        const { data: rows, error } = await db
            .from('bundle_orders')
            .select('id')
            .eq('status', 'completed')
            .eq('price_tier', 'commission')
            .not('api_key_id', 'is', null)
            .is('commission_credited_at', null)
            // Only orders whose commission is known: a KingFlexy order still waiting
            // for its figure would otherwise fill every batch for a week.
            .or('kf_commission.not.is.null,markup_amount.gt.0')
            .gte('updated_at', since)
            .order('updated_at', { ascending: true })
            .limit(20)
        if (error) return 0
        for (const row of (rows as any[]) || []) {
            await creditBundleCommissionForOrder({ orderId: row.id, supabase: db })
        }
        return ((rows as any[]) || []).length
    } catch {
        return 0
    }
}
