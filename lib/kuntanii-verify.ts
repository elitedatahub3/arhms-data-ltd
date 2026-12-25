/**
 * Kuntanii ("Server 3") number check for the MTN registration gate.
 *
 * A standalone copy of verifyKuntaniiNumbers in lib/kuntanii-service.ts, because that
 * module lazily imports lib/web-push (Node-only: http/https/net), and the gate is
 * bundled into the USSD route, which runs on the EDGE runtime. Importing the service
 * there breaks the production build. This file must stay fetch-only — no Node APIs,
 * no import of kuntanii-service or web-push.
 *
 * Same endpoint and reply as the service's version:
 *   POST /api/integrations/beneficiaries/verify { phoneNumbers }
 *   → { success, results: [{ phoneNumber, normalizedPhone, eligible, reason, message }] }
 */

const KUNTANII_API_KEY = process.env.KUNTANII_API_KEY || ''
const KUNTANII_API_URL = (process.env.KUNTANII_API_URL || 'https://kuntanii.com').replace(/\/+$/, '')
const CHUNK = 100

function normalizePhone(phoneNumber: string): string {
    let p = (phoneNumber || '').replace(/\s+/g, '').replace(/-/g, '').replace(/^\+/, '')
    if (p.startsWith('233')) p = '0' + p.slice(3)
    else if (!p.startsWith('0')) p = '0' + p
    return p
}

/** Which numbers Kuntanii will deliver to. Numbers in a chunk that errors land in `failed`. */
export async function verifyKuntaniiForGate(phoneNumbers: string[], timeoutMs: number): Promise<{
    success: boolean; allowed: Set<string>; failed: Set<string>; error?: string
}> {
    const allowed = new Set<string>(), failed = new Set<string>()
    if (!KUNTANII_API_KEY) return { success: false, allowed, failed: new Set(phoneNumbers), error: 'API key not configured' }

    let anyOk = false, lastError: string | undefined
    for (let i = 0; i < phoneNumbers.length; i += CHUNK) {
        const chunk = phoneNumbers.slice(i, i + CHUNK)
        try {
            const response = await fetch(`${KUNTANII_API_URL}/api/integrations/beneficiaries/verify`, {
                method: 'POST',
                headers: {
                    Accept: 'application/json',
                    Authorization: `Bearer ${KUNTANII_API_KEY}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ phoneNumbers: chunk.map(normalizePhone) }),
                signal: AbortSignal.timeout(timeoutMs),
                cache: 'no-store',
            })
            let data: any = null
            try { data = JSON.parse(await response.text()) } catch { data = null }
            if (!response.ok || data?.success !== true) {
                lastError = data?.message || `HTTP ${response.status}`
                chunk.forEach(n => failed.add(n))
                continue
            }
            anyOk = true
            const byLocal = new Map<string, any>()
            for (const r of data?.results || []) {
                byLocal.set(normalizePhone(String(r?.normalizedPhone || r?.phoneNumber || '')), r)
            }
            for (const n of chunk) {
                const r = byLocal.get(normalizePhone(n))
                if (!r) failed.add(n)
                else if (r.eligible === true) allowed.add(n)
            }
        } catch (err: any) {
            lastError = err?.message || 'Verify failed'
            chunk.forEach(n => failed.add(n))
        }
    }
    return { success: anyOk, allowed, failed, error: anyOk ? undefined : lastError }
}
