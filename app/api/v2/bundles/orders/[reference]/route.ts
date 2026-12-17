import { NextRequest } from 'next/server'
import {
    validateApiKey, isApiError, apiSuccessV2, apiError,
    logApiRequest, getClientIp, enforceRateLimit,
} from '@/lib/api-auth'

/**
 * Status of one Standard Bundle order. Commission Services key, like bills.
 *
 * Accepts our BNDL- reference or the partner's own `reference` from /purchase
 * (api_idempotency_key, unique per user). Always scoped to the caller's account,
 * so a reference can never read a stranger's order.
 */
const ENDPOINT = '/api/v2/bundles/orders/:reference'

export async function GET(
    request: NextRequest,
    { params }: { params: Promise<{ reference: string }> }
) {
    const startTime = Date.now()
    const ip = getClientIp(request)

    const auth = await validateApiKey(request, { version: 'v2', kind: 'commission' })
    if (isApiError(auth)) {
        logApiRequest({ apiKeyId: null, userId: null, endpoint: ENDPOINT, method: 'GET', statusCode: (auth as any).status, responseTimeMs: Date.now() - startTime, ip, errorMessage: 'Auth failed' })
        return auth
    }

    const limited = await enforceRateLimit(auth, 'orders')
    if (limited) return limited

    const { userId, apiKeyId, supabase } = auth
    const { reference } = await params

    if (!reference || reference.length > 100) {
        return apiError(400, 'Invalid reference')
    }

    // '*' so this still answers on a database where newer columns have not landed.
    const byOurs = await (supabase.from('bundle_orders') as any)
        .select('*')
        .eq('reference_code', reference)
        .eq('user_id', userId)
        .maybeSingle()
    const order = byOurs.data ?? (await (supabase.from('bundle_orders') as any)
        .select('*')
        .eq('api_idempotency_key', reference)
        .eq('user_id', userId)
        .maybeSingle()).data

    if (!order) {
        logApiRequest({ apiKeyId, userId, endpoint: ENDPOINT, method: 'GET', statusCode: 404, responseTimeMs: Date.now() - startTime, ip, errorMessage: 'Order not found' })
        return apiError(404, `No bundle order found with reference: ${reference}`)
    }

    logApiRequest({ apiKeyId, userId, endpoint: ENDPOINT, method: 'GET', statusCode: 200, responseTimeMs: Date.now() - startTime, ip })

    return apiSuccessV2({
        reference:         order.reference_code,
        client_reference:  order.api_idempotency_key ?? null,
        order_id:          order.id,
        status:            order.status,
        payment_status:    order.payment_status,
        network:           order.network,
        bundle:            order.bundle_label,
        validity:          order.validity,
        recipient:         order.beneficiary_phone,
        price:             Number(order.total_paid ?? 0),
        // Set only when a multi-part (Special) bundle delivered some parts and the
        // rest was refunded to your wallet.
        refunded_amount:   order.refunded_amount == null ? null : Number(order.refunded_amount),
        // What was credited to your commission wallet. Null until the order
        // completes and the provider's commission is known.
        commission_earned: order.commission_earned == null ? null : Number(order.commission_earned),
        note:              order.fulfillment_note ?? null,
        created_at:        order.created_at,
        updated_at:        order.updated_at,
    })
}
