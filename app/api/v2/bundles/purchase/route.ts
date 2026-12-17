import { NextRequest } from 'next/server'
import { waitUntil } from '@vercel/functions'
import {
    validateApiKey, isApiError, apiSuccessV2, apiError,
    logApiRequest, getClientIp, enforceRateLimit,
} from '@/lib/api-auth'
import { generateReferenceCode } from '@/lib/utils'
import { sendPushToAdmins } from '@/lib/web-push'
import { buildBundleIntent, bundleOrderColumns } from '@/lib/bundle-order-intent'
import { triggerBundleDispatch, BUNDLES_ADMIN_PATH } from '@/lib/bundle-dispatcher'
import { BUNDLES_API_CLOSED_MESSAGE, BUNDLES_API_PRICING, loadBundleApiContext } from '@/lib/bundle-api'
import { commissionSharePercent } from '@/lib/commission-earning'

/**
 * Buy a Standard Bundle from the partner's wallet. Commission Services key.
 *
 * Charged at face value; the partner's earning is a share of the provider's
 * commission, credited when the order completes (lib/commission-earning.ts).
 *
 * The same steps as app/api/bundles/create/route.ts (price server-side through
 * buildBundleIntent, deduct atomically, record, dispatch in the background), with
 * the API contract of app/api/v2/utilities/pay/route.ts:
 *
 * `reference` is the partner's IDEMPOTENCY key, stored per user in
 * api_idempotency_key. The order keeps our own BNDL- reference_code, because the
 * dispatcher sends that to KingFlexy/Datagod as THEIR idempotency key: it must be
 * unique across every partner, and a partner's "order_001" is not.
 *
 * Failed orders are refunded to the wallet automatically by the bundle settlement
 * code, the same as dashboard orders.
 */
const ENDPOINT = '/api/v2/bundles/purchase'
const REFERENCE_PATTERN = /^[A-Za-z0-9._-]{1,64}$/
const DUPLICATE_WINDOW_MS = 30_000

export async function POST(request: NextRequest) {
    const startTime = Date.now()
    const ip = getClientIp(request)

    const auth = await validateApiKey(request, { version: 'v2', kind: 'commission' })
    if (isApiError(auth)) {
        logApiRequest({ apiKeyId: null, userId: null, endpoint: ENDPOINT, method: 'POST', statusCode: (auth as any).status, responseTimeMs: Date.now() - startTime, ip, errorMessage: 'Auth failed' })
        return auth
    }

    const limited = await enforceRateLimit(auth, 'pay')
    if (limited) return limited

    const { userId, apiKeyId, userRole, supabase } = auth
    const db = supabase as any
    const log = (statusCode: number, errorMessage?: string) =>
        logApiRequest({ apiKeyId, userId, endpoint: ENDPOINT, method: 'POST', statusCode, responseTimeMs: Date.now() - startTime, ip, errorMessage })

    let body: any
    try { body = await request.json() } catch {
        log(400, 'Invalid JSON')
        return apiError(400, 'Invalid JSON body')
    }

    const { network, bundle_key, recipient, reference: clientRef } = body ?? {}

    if (!network || !bundle_key || !recipient) {
        log(400, 'Missing fields')
        return apiError(400, 'network, bundle_key and recipient are required. Get bundle_key from GET /api/v2/bundles/catalog.')
    }
    if (clientRef !== undefined && clientRef !== null && !REFERENCE_PATTERN.test(String(clientRef))) {
        log(400, 'Bad reference')
        return apiError(400, 'reference must be 1–64 characters of letters, numbers, dot, underscore or hyphen')
    }
    const idempotencyKey = clientRef ? String(clientRef) : null

    // ── Idempotent replay ────────────────────────────────────────────────────
    // Before the switch check and the catalog round trip: a retry of an order that
    // already went through must always get its answer, even if the API has since
    // been closed.
    if (idempotencyKey) {
        const { data: existing } = await db
            .from('bundle_orders')
            .select('id, reference_code, status')
            .eq('user_id', userId)
            .eq('api_idempotency_key', idempotencyKey)
            .maybeSingle()
        if (existing) {
            log(200)
            return apiSuccessV2({
                reference:         existing.reference_code,
                order_id:          existing.id,
                status:            existing.status,
                already_processed: true,
            })
        }
    }

    const ctx = await loadBundleApiContext(db)
    if (!ctx.open) {
        log(503, 'Bundles API closed')
        return apiError(503, BUNDLES_API_CLOSED_MESSAGE)
    }

    const built = await buildBundleIntent(
        { network, bundleKey: bundle_key, phone: String(recipient).replace(/\s+/g, '') },
        ctx.settings,
        BUNDLES_API_PRICING
    )
    if (!built.ok) {
        log(built.status || 400, built.error)
        // A 502 carries the supplier's own error text, which names the supplier.
        // Partners get a retryable message instead; the log keeps the real one.
        if (built.status === 502) {
            return apiError(502, 'The bundle catalogue could not be reached. Nothing was charged. Please retry shortly.')
        }
        return apiError(built.status || 400, built.error || 'Invalid order')
    }
    const intent = built.intent

    // ── 30-second duplicate window ───────────────────────────────────────────
    // Only without a reference: with one, the replay above already answered.
    if (!idempotencyKey) {
        const { data: recent } = await db
            .from('bundle_orders')
            .select('reference_code')
            .eq('user_id', userId)
            .eq('beneficiary_phone', intent.phone)
            .eq('bundle_label', intent.bundle.size)
            .eq('network', intent.network)
            .gte('created_at', new Date(Date.now() - DUPLICATE_WINDOW_MS).toISOString())
            .limit(1)
        if (recent?.length) {
            log(409, 'Duplicate within 30s')
            return apiError(409, `This bundle was bought for ${intent.phone} within the last 30 seconds (${recent[0].reference_code}). Send a unique "reference" to place distinct orders, or reuse the original request's reference to retry it safely.`)
        }
    }

    // ── Atomic wallet deduction ──────────────────────────────────────────────
    const { data: deductResult, error: deductError } = await db.rpc('deduct_wallet_balance', {
        p_user_id: userId,
        p_amount: intent.totalPaid,
    })
    if (deductError) {
        if (deductError.message?.includes('INSUFFICIENT_BALANCE')) {
            log(402, 'Insufficient balance')
            return apiError(402, 'Insufficient wallet balance. Top up your wallet and retry.')
        }
        log(500, deductError.message)
        return apiError(500, 'Payment processing failed')
    }
    const walletRow = deductResult?.[0] || deductResult
    const walletId = walletRow?.wallet_id
    const newBalance = walletRow?.new_balance
    if (!walletId) {
        log(404, 'Wallet not found')
        return apiError(404, 'Wallet not found')
    }

    const referenceCode = `BNDL-${generateReferenceCode()}`

    const { data: order, error: orderError } = await db
        .from('bundle_orders')
        .insert({
            user_id:             userId,
            user_role:           userRole,
            ...bundleOrderColumns(intent),
            reference_code:      referenceCode,
            status:              'pending',
            payment_method:      'wallet',
            payment_status:      'paid',
            source:              'api',
            api_key_id:          apiKeyId,
            api_idempotency_key: idempotencyKey,
        })
        .select('id')
        .single()

    if (orderError || !order) {
        // Nothing was bought: put the money straight back.
        const { error: creditError } = await db.rpc('credit_wallet_balance', { p_user_id: userId, p_amount: intent.totalPaid })
        if (creditError) console.error('[API Bundles] CRITICAL: refund after failed insert failed:', creditError)

        // Two concurrent requests with the same reference: the loser hits the unique
        // index. Answer it as the replay it is.
        if (idempotencyKey && orderError?.code === '23505') {
            const { data: winner } = await db
                .from('bundle_orders')
                .select('id, reference_code, status')
                .eq('user_id', userId)
                .eq('api_idempotency_key', idempotencyKey)
                .maybeSingle()
            if (winner) {
                log(200)
                return apiSuccessV2({ reference: winner.reference_code, order_id: winner.id, status: winner.status, already_processed: true })
            }
        }
        log(500, orderError?.message)
        return apiError(500, 'Failed to create the order. You have not been charged.')
    }

    waitUntil(triggerBundleDispatch(order.id))

    // `source` is behind a CHECK: payment/refund/admin/purchase/referral only.
    const { error: txError } = await db.from('wallet_transactions').insert({
        wallet_id:   walletId,
        user_id:     userId,
        type:        'debit',
        amount:      intent.totalPaid,
        description: `API ${intent.label} bundle to ${intent.phone}`,
        reference:   referenceCode,
        source:      'purchase',
        status:      'completed',
    })
    if (txError) console.error('[API Bundles] Wallet tx insert error:', txError.message)

    waitUntil(sendPushToAdmins({
        title: 'New API Standard Bundle order',
        body:  `API · ${intent.label} → ${intent.phone} · GHS ${intent.totalPaid.toFixed(2)}`,
        url:   BUNDLES_ADMIN_PATH,
    }).catch(() => {}))

    const sharePercent = await commissionSharePercent(supabase)

    log(201)
    return apiSuccessV2({
        reference:   referenceCode,
        order_id:    order.id,
        status:      'pending',
        network:     intent.network,
        bundle:      intent.bundle.size,
        validity:    intent.bundle.validity,
        recipient:   intent.phone,
        price:       intent.totalPaid,
        // What the partner will earn once the order completes, as a share of the
        // provider's commission, not what they have earned now.
        commission_share_percent: sharePercent,
        new_balance: newBalance,
    })
}
