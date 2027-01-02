import { NextRequest, NextResponse } from 'next/server'
import { Ratelimit } from '@upstash/ratelimit'
import { Redis } from '@upstash/redis'
import { loadSmsContext, smsBlockReason, isCustomerSmsEnabled, SMS_DISABLED_MESSAGE } from '@/lib/sms/sms-purchase'
import { sendCampaign } from '@/lib/sms/send-campaign'

export const dynamic = 'force-dynamic'

/**
 * Win-back SMS: a text to customers who bought from this shop and then went quiet.
 *
 * The audience is always worked out here, never taken from the browser. The
 * campaign reference starts with "winback-", which is what shop_quiet_customers()
 * looks for to leave people alone for 14 days afterwards.
 */
const WINDOWS = [14, 30, 60] as const

// Same prefix and limit as /api/sms/send, so the two share one allowance.
let sendRateLimit: Ratelimit | null = null
try {
    sendRateLimit = new Ratelimit({ redis: Redis.fromEnv(), limiter: Ratelimit.slidingWindow(20, '10 m'), prefix: 'rl:customer-sms-send' })
} catch (e) {
    console.error('[SmsWinback] Redis init failed, send rate limit disabled:', e)
}

interface Audience { total: number; phones: string[]; sample: Array<{ phone: string; last_order: string }> }

async function quietCustomers(db: any, shopId: string, accountId: string, days: number): Promise<Audience> {
    const { data, error } = await db.rpc('shop_quiet_customers', { p_shop_id: shopId, p_account_id: accountId, p_days: days })
    if (error) throw new Error(error.message)
    return data as Audience
}

async function loadShopContext() {
    const ctx = await loadSmsContext()
    if ('error' in ctx) return { ok: false as const, error: ctx.error, status: ctx.status }
    if (ctx.scope !== 'shop' || !ctx.shop) return { ok: false as const, error: 'You need a shop to win customers back', status: 400 }
    if (!isCustomerSmsEnabled(ctx.settingsMap)) return { ok: false as const, error: SMS_DISABLED_MESSAGE, status: 503 }
    const blocked = smsBlockReason(ctx.shop, ctx.sub, ctx.userStatus)
    if (blocked) return { ok: false as const, error: blocked, status: 403 }
    return { ok: true as const, ctx, shop: ctx.shop }
}

export async function GET() {
    try {
        const loaded = await loadShopContext()
        if (loaded.ok === false) return NextResponse.json({ error: loaded.error }, { status: loaded.status })
        const { ctx, shop } = loaded

        const audiences = await Promise.all(WINDOWS.map((d) => quietCustomers(ctx.supabaseAdmin, shop.id, ctx.account.id, d)))
        return NextResponse.json({
            windows: WINDOWS.map((days, i) => ({
                days,
                count: audiences[i].phones.length,
                sample: audiences[i].sample,
            })),
        })
    } catch (error) {
        console.error('[SmsWinback] GET error:', error)
        return NextResponse.json({ error: 'Your quiet customers could not be loaded. Try again in a moment.' }, { status: 500 })
    }
}

export async function POST(request: NextRequest) {
    try {
        const loaded = await loadShopContext()
        if (loaded.ok === false) return NextResponse.json({ error: loaded.error }, { status: loaded.status })
        const { ctx, shop } = loaded

        try {
            if (sendRateLimit && !(await sendRateLimit.limit(ctx.authUser.id)).success) {
                return NextResponse.json({ error: 'Too many sends in a short time. Please wait a few minutes.' }, { status: 429 })
            }
        } catch (e) {
            console.error('[SmsWinback] Rate limit check failed, proceeding:', e)
        }

        const body: any = await request.json().catch(() => ({}))
        const days = Number(body.days)
        if (!(WINDOWS as readonly number[]).includes(days)) return NextResponse.json({ error: 'Choose how long customers have been quiet' }, { status: 400 })
        if (!/^[0-9a-f-]{36}$/i.test(String(body.reference || ''))) return NextResponse.json({ error: 'Reload the page and try again' }, { status: 400 })

        const audience = await quietCustomers(ctx.supabaseAdmin, shop.id, ctx.account.id, days)

        // Called even when the audience is empty: on a retry everyone has just been
        // texted, and the reference returns that first send instead of an error.
        const result = await sendCampaign({
            db: ctx.supabaseAdmin,
            account: ctx.account,
            mode: ctx.mode,
            scope: 'shop',
            settingsMap: ctx.settingsMap,
            shopId: shop.id,
            source: 'dashboard',
            message: body.message,
            sender: body.sender,
            recipients: audience.phones,
            reference: `winback-${days}-${body.reference}`,
        })
        if (result.ok === false) {
            const error = !audience.phones.length && result.status === 400 && /recipients/i.test(result.error)
                ? 'Nobody is left to text in this group right now.'
                : result.error
            return NextResponse.json({ error, ...result.extra }, { status: result.status })
        }
        return NextResponse.json({ success: true, ...result.data })
    } catch (error) {
        console.error('[SmsWinback] POST error:', error)
        return NextResponse.json({ error: 'The text could not be sent. Check History before trying again.' }, { status: 500 })
    }
}
