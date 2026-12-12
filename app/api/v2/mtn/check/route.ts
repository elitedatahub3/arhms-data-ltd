import { NextRequest } from 'next/server'
import {
    validateApiKey, isApiError, apiSuccessV2, apiError,
    logApiRequest, getClientIp, enforceRateLimit,
} from '@/lib/api-auth'
import { checkMtnNumbersForApi, REGISTRATION_WAIT_TEXT, type ApiMtnCheckStatus } from '@/lib/mtn-registration-gate'

/**
 * Is this MTN number registered for data? The same check the purchase endpoints run
 * when the "API Users" MTN switch is on, so an integrator can ask before buying
 * instead of learning from a 409 MTN_NOT_REGISTERED.
 *
 * Free, standard key. Capped at 20 numbers: BundlePortal checks one number per call
 * (10 at a time on a 4s budget), so 20 keeps a request to a few seconds.
 */
export const maxDuration = 30

const ENDPOINT = '/api/v2/mtn/check'
const MAX_NUMBERS = 20

export async function POST(request: NextRequest) {
    const startTime = Date.now()
    const ip = getClientIp(request)
    const log = (statusCode: number, errorMessage?: string, ids?: { apiKeyId: string | null; userId: string | null }) =>
        logApiRequest({ apiKeyId: ids?.apiKeyId ?? null, userId: ids?.userId ?? null, endpoint: ENDPOINT, method: 'POST', statusCode, responseTimeMs: Date.now() - startTime, ip, errorMessage })

    const auth = await validateApiKey(request, { version: 'v2', kind: 'standard' })
    if (isApiError(auth)) {
        log((auth as any).status, 'Auth failed')
        return auth
    }

    const limited = await enforceRateLimit(auth, 'mtn_check')
    if (limited) return limited

    const { userId, apiKeyId, supabase } = auth
    const ids = { apiKeyId, userId }

    // Same refusal as the purchase endpoints, so a sub-agent is not told a number
    // can_buy on an API they cannot buy through.
    const { data: subAgent } = await (supabase.from('sub_agents') as any)
        .select('id').eq('user_id', userId).maybeSingle()
    if (subAgent) {
        log(403, 'Sub-agents not supported on the API', ids)
        return apiError(403, 'Sub-agents are not yet available on the API. Please use the dashboard instead.')
    }

    let body: any
    try {
        body = await request.json()
    } catch {
        log(400, 'Invalid JSON', ids)
        return apiError(400, 'Request body must be JSON: { "numbers": ["0241234567"] }')
    }

    const numbers: unknown = Array.isArray(body?.numbers)
        ? body.numbers
        : (typeof body?.number === 'string' ? [body.number] : null)

    if (!Array.isArray(numbers) || numbers.length === 0) {
        log(400, 'No numbers', ids)
        return apiError(400, 'Send "numbers": an array of 1 to 20 phone numbers (or "number": a single one).')
    }
    if (numbers.length > MAX_NUMBERS) {
        log(400, 'Too many numbers', ids)
        return apiError(400, `At most ${MAX_NUMBERS} numbers per request. Split larger lists across several requests.`)
    }
    if (numbers.some(n => typeof n !== 'string' && typeof n !== 'number')) {
        log(400, 'Bad number type', ids)
        return apiError(400, 'Every entry in "numbers" must be a string.')
    }

    try {
        const { items, gateOn } = await checkMtnNumbersForApi(supabase, numbers.map(n => String(n)))

        const summary: Record<ApiMtnCheckStatus, number> = { registered: 0, not_registered: 0, unknown: 0, not_mtn: 0, invalid: 0 }
        for (const item of items) summary[item.status]++

        const results = items.map(item => item.status === 'not_registered'
            // Asking Agent Portal submits the number to MTN, as the purchase path does.
            ? { ...item, submitted: true, estimated_wait: REGISTRATION_WAIT_TEXT }
            : item)

        log(200, undefined, ids)
        return apiSuccessV2({ results, summary, purchase_gate: gateOn ? 'on' : 'off' })
    } catch (error: any) {
        console.error('[API v2 mtn/check] failed:', error?.message)
        log(500, error?.message, ids)
        return apiError(500, 'Could not check these numbers right now. Please try again.')
    }
}
