/**
 * Utility-bill reconciliation sweep, run once per provider by its own cron:
 *
 *   /api/cron/sync-kingflexy-utility → runUtilitySweep('kingflexy')
 *   /api/cron/sync-datagod-utility   → runUtilitySweep('datagod')
 *
 * Each sweep touches only its own provider's orders, so the two jobs never ask
 * about the same order twice:
 *   - orders already sent belong to the provider stamped on utility_orders.provider
 *     at claim time (no/unknown provider = KingFlexy, the pre-switch default);
 *   - paid-but-never-sent orders have no provider yet, so they belong to whichever
 *     provider the admin currently has selected for that biller.
 *
 * Datagod sends no webhooks, so for Datagod-routed billers its sweep is the ONLY
 * thing that ever completes an order. KingFlexy webhooks are fire-and-forget with a
 * single retry, so its sweep is the fallback for any delivery lost to a deploy.
 *
 * Not gated on CRON_JOBS_ENABLED: it settles money that has already moved.
 */
import { createServerClient } from '@/lib/supabase'
import { sendPushToAdmins } from '@/lib/web-push'
import { UTILITY_SERVICES, UTILITY_SERVICE_KEYS, isUtilityService } from '@/lib/hubtel-utility-service'
import {
    getUtilityOrderStatusForOrder,
    orderUtilityProvider,
    parseUtilityProvider,
    utilityProviderSettingKey,
    UTILITY_PROVIDER_LABEL,
    type UtilityProvider,
} from '@/lib/utility-provider'
import { finalizeUtilityOrder } from '@/lib/utility-order-completion'

const STALE_MINUTES = 2
// One alert per order. Re-notifying every few minutes forever trains admins to
// ignore the alert entirely.
const ALERT_CUTOFF_MINUTES = 60
const BATCH = 25
// Datagod's default per-key limit is 30 status calls a minute, shared with live
// traffic (lookups, the admin test), so its sweep stays well under it.
const DATAGOD_STATUS_PER_RUN = 15
// Each Datagod send is a lookup + a pay against a 10/minute purchase limit.
const DATAGOD_SENDS_PER_RUN = 3

/**
 * How old a paid-but-undispatched order may be before the sweep will still send it.
 * Paying a days-old bill is its own kind of wrong: the customer has very likely
 * paid it elsewhere by then, and a bill payment cannot be recalled.
 */
const RESCUE_WINDOW_HOURS = 24

export interface UtilitySweepResult {
    provider: UtilityProvider
    checked: number
    completed: number
    failed: number
    pending: number
    rescued: number
    flagged: number
    errors: string[]
}

export async function runUtilitySweep(provider: UtilityProvider): Promise<UtilitySweepResult> {
    const supabase = createServerClient() as any
    const providerLabel = UTILITY_PROVIDER_LABEL[provider]
    const tag = provider === 'datagod' ? '[CronDgUtility]' : '[CronKfUtility]'
    const results: UtilitySweepResult = { provider, checked: 0, completed: 0, failed: 0, pending: 0, rescued: 0, flagged: 0, errors: [] }
    const staleCutoff = new Date(Date.now() - STALE_MINUTES * 60 * 1000).toISOString()

    // ── 1. Sent, awaiting settlement ─────────────────────────────────────────
    let openQuery = supabase
        .from('utility_orders')
        .select('id, reference_code, external_transaction_id, provider, service, account_number, account_name, bill_amount, total_paid, status, dispatch_claimed_at, created_at')
        .in('status', ['pending', 'processing'])
        .not('dispatch_claimed_at', 'is', null)
        .lt('created_at', staleCutoff)
        .order('created_at', { ascending: true })
        .limit(provider === 'datagod' ? DATAGOD_STATUS_PER_RUN : BATCH)

    openQuery = provider === 'datagod'
        ? openQuery.eq('provider', 'datagod')
        : openQuery.or('provider.is.null,provider.neq.datagod')

    const { data: openOrders, error } = await openQuery
    if (error) throw new Error(`utility_orders query failed: ${error.message}`)

    for (const order of (openOrders || [])) {
        results.checked++
        const label = isUtilityService(order.service) ? UTILITY_SERVICES[order.service].label : order.service

        // Claimed but no supplier reference means the process died between claiming
        // the latch and hearing back. KingFlexy cannot be asked about an order we have
        // no handle on, and re-sending could pay the bill twice — a human decides.
        // Datagod is asked by OUR reference_code, so it falls through.
        if (!order.external_transaction_id && orderUtilityProvider(order) !== 'datagod') {
            const ageMin = (Date.now() - new Date(order.created_at).getTime()) / 60000
            if (ageMin < ALERT_CUTOFF_MINUTES) {
                results.flagged++
                await sendPushToAdmins({
                    title: '⚠️ Bill payment with no supplier reference',
                    body: `${order.reference_code}: ${label} GHS ${Number(order.bill_amount).toFixed(2)} was claimed but never got a ${providerLabel} reference. Check their dashboard before re-sending.`,
                    url: '/admin/utilities',
                }).catch(() => {})
            }
            continue
        }

        const status = await getUtilityOrderStatusForOrder(order)

        if (!status.success && status.notFound && provider === 'datagod' && !order.external_transaction_id) {
            // Datagod has never heard of this reference AND we never got an answer
            // from /pay. A 404 is not proof nothing was charged, so a human decides.
            // A fresh claim may simply still be mid-dispatch (lookup + pay), so wait.
            const claimAgeMin = (Date.now() - new Date(order.dispatch_claimed_at).getTime()) / 60000
            if (claimAgeMin < STALE_MINUTES) { results.pending++; continue }
            if (claimAgeMin < ALERT_CUTOFF_MINUTES) {
                results.flagged++
                await sendPushToAdmins({
                    title: '⚠️ Bill payment unknown to Datagod',
                    body: `${order.reference_code}: ${label} GHS ${Number(order.bill_amount).toFixed(2)} was claimed but Datagod has no order under this reference. Check their dashboard before refunding or re-sending.`,
                    url: '/admin/utilities',
                }).catch(() => {})
            }
            continue
        }

        if (!status.success) {
            // Could not reach them. Leave the order as it is; try again next sweep.
            results.errors.push(`${order.reference_code}: ${status.error}`)
            continue
        }

        if (status.status === 'completed') {
            // Commission first: creditCommissionForOrder re-reads the row and pays an
            // API partner a share of this number.
            await supabase
                .from('utility_orders')
                .update({
                    commission: status.commissionEarned ?? null,
                    ...(provider === 'datagod' && !order.external_transaction_id
                        ? { external_transaction_id: order.reference_code }
                        : {}),
                    account_name: status.accountName ?? order.account_name ?? null,
                    provider_response: (status.raw ?? null) as any,
                    updated_at: new Date().toISOString(),
                })
                .eq('id', order.id)

            await finalizeUtilityOrder({ orderId: order.id, status: 'completed' })
            results.completed++
            continue
        }

        if (status.status === 'failed' || status.status === 'refunded') {
            // They say plainly the bill was not paid: the customer's money goes back.
            await finalizeUtilityOrder({
                orderId: order.id,
                status: 'failed',
                note: `${providerLabel} reported the ${label} payment as ${status.status}.`,
                refund: true,
            })
            results.failed++
            continue
        }

        results.pending++
    }

    // ── 2. Paid but never dispatched ─────────────────────────────────────────
    // These carry no provider yet, so they belong to whichever provider the admin
    // currently has selected for their biller.
    const { data: settingRows } = await supabase
        .from('admin_settings')
        .select('key, value')
        .in('key', UTILITY_SERVICE_KEYS.map(s => utilityProviderSettingKey(s)))
    const chosen: Record<string, UtilityProvider> = {}
    for (const s of UTILITY_SERVICE_KEYS) chosen[s] = 'kingflexy'
    for (const row of (settingRows || [])) {
        const service = String(row.key).replace(/^utility_provider_/, '')
        chosen[service] = parseUtilityProvider(row.value)
    }
    const myServices = UTILITY_SERVICE_KEYS.filter(s => chosen[s] === provider)

    if (myServices.length > 0) {
        const rescueFloor = new Date(Date.now() - RESCUE_WINDOW_HOURS * 3600 * 1000).toISOString()

        const { data: undispatched } = await supabase
            .from('utility_orders')
            .select('id, reference_code, service, bill_amount, account_number, created_at')
            .eq('status', 'pending')
            .eq('payment_status', 'paid')
            .is('dispatch_claimed_at', null)
            .in('service', myServices)
            .lt('created_at', staleCutoff)
            .order('created_at', { ascending: true })
            .limit(provider === 'datagod' ? DATAGOD_SENDS_PER_RUN : BATCH)

        for (const order of (undispatched || [])) {
            const label = isUtilityService(order.service) ? UTILITY_SERVICES[order.service].label : order.service
            results.checked++

            if (order.created_at < rescueFloor) {
                results.flagged++
                await sendPushToAdmins({
                    title: '⚠️ Paid bill was never sent',
                    body: `${order.reference_code}: ${label} GHS ${Number(order.bill_amount).toFixed(2)} → ${order.account_number} was charged but never dispatched, and is now over ${RESCUE_WINDOW_HOURS}h old. Fulfil or refund it by hand.`,
                    url: '/admin/utilities',
                }).catch(() => {})
                continue
            }

            // triggerUtilityFulfillment claims dispatch_claimed_at with a conditional
            // UPDATE first, so racing the admin Retry button cannot pay twice.
            const { triggerUtilityFulfillment } = await import('@/lib/utility-fulfillment-dispatcher')
            const sent = await triggerUtilityFulfillment(order.id)
            if (sent.dispatched) {
                results.rescued++
                console.log(`${tag} Rescued undispatched order ${order.reference_code}`)
            } else {
                results.errors.push(`${order.reference_code}: ${sent.reason}`)
            }
        }
    }

    return results
}
