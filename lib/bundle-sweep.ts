/**
 * Standard Bundle reconciliation sweep, run once per provider by its own cron:
 *
 *   /api/cron/sync-kingflexy-bundles → runBundleSweep('kingflexy')
 *   /api/cron/sync-datagod-bundles   → runBundleSweep('datagod')
 *
 * Each sweep touches ONLY orders whose bundle_orders.provider matches, so the two
 * jobs never ask about the same order twice. Datagod sends no webhooks, so for
 * Datagod orders its sweep (plus the buyer opening History) is the ONLY way they
 * settle.
 *
 * Not gated on CRON_JOBS_ENABLED: it settles money that has already moved.
 *
 *  1. 'processing' orders older than STALE_MINUTES: ask the provider. A 404 means
 *     they never received it, so it is re-sent with the SAME reference (their
 *     idempotency key).
 *  2. Paid but never dispatched: dispatch, inside RESCUE_WINDOW_HOURS.
 *  3. Older than RESCUE_WINDOW_HOURS and still open: alert an admin once.
 *  4. Failed but never refunded (the wallet credit errored): retry the refund.
 */
import { createServerClient } from '@/lib/supabase'
import { sendPushToAdmins } from '@/lib/web-push'
import { reconcileBundleOrder, retryMissedRefund } from '@/lib/bundle-settlement'
import { triggerBundleDispatch, BUNDLES_ADMIN_PATH } from '@/lib/bundle-dispatcher'
import { BUNDLE_PROVIDER_LABEL, type BundleProvider } from '@/lib/bundle-provider'

const STALE_MINUTES = 2
const BATCH = 25
const RESCUE_WINDOW_HOURS = 24
// Datagod's default per-key limits are 30 status and 10 purchase calls a minute,
// shared with live traffic, so its sweep stays well under both.
const DATAGOD_STATUS_PER_RUN = 15
const DATAGOD_SENDS_PER_RUN = 5
// cron-job.org gives up at 30s and disables a job that keeps timing out. A Special
// Bundle needs several calls, so start no new order after this; the rest wait.
const TIME_BUDGET_MS = 20_000

export interface BundleSweepResult {
    provider: BundleProvider
    checked: number
    rescued: number
    flagged: number
    errors: string[]
    outcomes: Record<string, number>
}

export async function runBundleSweep(provider: BundleProvider): Promise<BundleSweepResult> {
    const startedAt = Date.now()
    const outOfTime = () => Date.now() - startedAt > TIME_BUDGET_MS
    const supabase = createServerClient() as any
    const label = BUNDLE_PROVIDER_LABEL[provider]
    const results: BundleSweepResult = { provider, checked: 0, rescued: 0, flagged: 0, errors: [], outcomes: {} }
    const bump = (k: string) => { results.outcomes[k] = (results.outcomes[k] || 0) + 1 }

    const statusCap = provider === 'datagod' ? DATAGOD_STATUS_PER_RUN : BATCH
    const sendCap = provider === 'datagod' ? DATAGOD_SENDS_PER_RUN : BATCH

    const staleCutoff = new Date(Date.now() - STALE_MINUTES * 60_000).toISOString()
    const rescueFloor = new Date(Date.now() - RESCUE_WINDOW_HOURS * 3_600_000).toISOString()

    // ── 1. In flight ─────────────────────────────────────────────────────────
    const { data: inFlight, error } = await supabase
        .from('bundle_orders')
        .select('*')
        .eq('provider', provider)
        .eq('status', 'processing')
        .lt('updated_at', staleCutoff)
        .order('updated_at', { ascending: true })
        .limit(statusCap)

    if (error) throw new Error(`bundle_orders query failed: ${error.message}`)

    for (const order of (inFlight || [])) {
        if (outOfTime()) break
        results.checked++
        const outcome = await reconcileBundleOrder(order, { resendIfMissing: true })
        bump(outcome)

        if ((outcome === 'in_flight' || outcome === 'status_unavailable') && order.created_at < rescueFloor && !order.flagged_at) {
            results.flagged++
            await flag(supabase, order, `has been processing at ${label} for over ${RESCUE_WINDOW_HOURS}h. Check it with them, then complete or refund it.`)
        } else if (outcome === 'in_flight' || outcome === 'status_unavailable' || outcome === 'resent') {
            // Touch updated_at so the oldest rows do not hog every batch.
            await supabase.from('bundle_orders').update({ updated_at: new Date().toISOString() }).eq('id', order.id).eq('status', 'processing')
        }
    }

    // ── 2/3. Paid, never dispatched ──────────────────────────────────────────
    const { data: undispatched } = await supabase
        .from('bundle_orders')
        .select('*')
        .eq('provider', provider)
        .eq('status', 'pending')
        .eq('payment_status', 'paid')
        .lt('created_at', staleCutoff)
        .is('flagged_at', null)
        .order('created_at', { ascending: true })
        .limit(sendCap)

    for (const order of (undispatched || [])) {
        if (outOfTime()) break
        results.checked++
        if (order.created_at < rescueFloor) {
            results.flagged++
            await flag(supabase, order, `was paid but never sent, and is over ${RESCUE_WINDOW_HOURS}h old. Send or refund it by hand.`)
            continue
        }
        const sent = await triggerBundleDispatch(order.id)
        if (sent.dispatched) results.rescued++
        else if (sent.reason !== 'auto-dispatch is off') results.errors.push(`${order.reference_code}: ${sent.reason}`)
    }

    // ── 4. Failed but never refunded ─────────────────────────────────────────
    const { data: owed } = await supabase
        .from('bundle_orders')
        .select('*')
        .eq('provider', provider)
        .eq('status', 'failed')
        .eq('payment_status', 'paid')
        .limit(BATCH)

    for (const order of (owed || [])) {
        if (outOfTime()) break
        results.checked++
        if (await retryMissedRefund(order)) bump('refund_retried')
        else results.errors.push(`${order.reference_code}: refund retry failed`)
    }

    return results
}

async function flag(supabase: any, order: any, why: string) {
    await supabase.from('bundle_orders').update({ flagged_at: new Date().toISOString() }).eq('id', order.id)
    await sendPushToAdmins({
        title: 'Standard Bundle needs attention',
        body: `${order.reference_code}: ${order.network} ${order.bundle_label} to ${order.beneficiary_phone} ${why}`,
        url: BUNDLES_ADMIN_PATH,
    }).catch(() => {})
}
