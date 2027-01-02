/**
 * Test: promo codes from checkout to settlement
 * (app/api/shop/initialize/route.ts, lib/shop-promo.ts, lib/shop-order-processor.ts)
 *
 * Drives the REAL checkout route and the REAL processShopOrder against one in-memory
 * database, with the gateway and supplier stubbed. Pins:
 *   - the amount charged at checkout is accepted at settlement, at every fee and level;
 *   - the discount lands on the seller only: uplines and ARHMS earn what they always did;
 *   - a paid order is created even if the code was switched off or its hold released;
 *   - settling twice makes one order and counts one use;
 *   - a failed redemption lookup is retryable, never an "amount mismatch";
 *   - an order with no code is priced exactly as before.
 *
 * No network, no database. reserve_shop_promo() is SQL; here it is a small double, so
 * its locking is NOT covered by this file.
 *
 *   TS_NODE_COMPILER_OPTIONS='{"module":"commonjs","moduleResolution":"node"}' \
 *     npx ts-node --transpile-only scripts/test-shop-promo.ts
 */
import Module from 'module'
import path from 'path'

const ROOT = path.resolve(__dirname, '..')
type Row = Record<string, any>
let tables: Record<string, Row[]> = {}
let breakRedemptionReads = false
const charges: any[] = []
const meta = new Map<string, any>()
const issues: string[] = []
let gatewayOk = true

function from(table: string) {
    const q: any = { op: 'select', filters: [] as Array<(r: Row) => boolean>, payload: null }
    const run = () => {
        if (table === 'shop_promo_redemptions' && q.op === 'select' && breakRedemptionReads) {
            return { data: null, error: { code: '57014', message: 'timeout' } }
        }
        const rows = (tables[table] = tables[table] || [])
        const hit = rows.filter((r) => q.filters.every((f: any) => f(r)))
        if (q.op === 'insert') {
            const added = [].concat(q.payload).map((p: any, i: number) => ({ id: `${table}-${rows.length + i + 1}`, ...p }))
            rows.push(...added)
            return { data: added, error: null }
        }
        if (q.op === 'update') hit.forEach((r) => Object.assign(r, q.payload))
        return { data: hit, error: null, count: hit.length }
    }
    const api: any = {
        select: () => api,
        insert(p: any) { q.op = 'insert'; q.payload = p; return api },
        update(p: any) { q.op = 'update'; q.payload = p; return api },
        eq(c: string, v: any) { q.filters.push((r: Row) => r[c] === v); return api },
        in(c: string, v: any[]) { q.filters.push((r: Row) => v.includes(r[c])); return api },
        order: () => api, limit: () => api, not: () => api, is: () => api,
        single: async () => { const r = run(); return { data: r.data?.[0] ?? null, error: r.error } },
        maybeSingle: async () => { const r = run(); return { data: r.data?.[0] ?? null, error: r.error } },
        then: (res: any, rej: any) => Promise.resolve(run()).then(res, rej),
    }
    return api
}
const db = {
    from,
    rpc: async (name: string, p: any) => {
        if (name !== 'reserve_shop_promo') return { data: null, error: null }
        const promo = tables.shop_promo_codes.find((r) => r.id === p.p_promo_id)!
        const all = tables.shop_promo_redemptions
        all.filter((r) => r.promo_id === promo.id && r.customer_phone === p.p_phone && r.status === 'held').forEach((r) => { r.status = 'released' })
        if (promo.max_uses != null && all.filter((r) => r.promo_id === promo.id && r.status !== 'released').length >= promo.max_uses) {
            return { data: { ok: false, reason: 'used_up' }, error: null }
        }
        all.push({ promo_id: promo.id, shop_id: promo.shop_id, package_id: p.p_package_id, reference: p.p_reference, customer_phone: p.p_phone, original_price: p.p_original, discount: p.p_discount, status: 'held' })
        return { data: { ok: true }, error: null }
    },
}

class FakeRedis { static fromEnv() { return new FakeRedis() } async get() { return null } async set() { return 'OK' } async del() { return 1 } }
const stubs: Record<string, any> = {
    supabase: { createServerClient: () => db },
    'supabase-server': { createRouteHandlerClient: async () => db },
    'shop-meta-store': {
        saveShopMeta: async (ref: string, m: any) => { meta.set(ref, m) },
        getShopMeta: async (ref: string) => meta.get(ref) ?? null,
        deleteShopMeta: async (ref: string) => { meta.delete(ref) },
        markShopPaymentSettled: async () => {},
        markShopPaymentIssue: async (_r: string, e: string) => { issues.push(e) },
    },
    'paystack-momo-checkout': {
        startPaystackMomoCharge: async (c: any) => {
            charges.push(c)
            return gatewayOk ? { ok: true, body: { success: true, gateway: 'paystack_momo', reference: c.reference } }
                : { ok: false, safeToMarkFailed: true, httpStatus: 502, body: { error: 'gateway down' } }
        },
        submitPaystackMomoOtp: async () => ({ ok: true, body: {} }),
        markPaystackMomoPending: async () => {}, clearPaystackMomoPending: async () => {},
    },
    'mtn-registration-gate': { isMtnGateEnabled: async () => false, checkMtnRegistrationAdvisory: async () => ({ gated: false }), checkMtnRegistration: async () => ({ gated: false }), MTN_UNREGISTERED_WARNING: 'W', registrationRequiredBody: () => ({}) },
    'shop-service': { creditShopProfit: async () => {} },
    'web-push': { sendPushToUser: async () => {} },
    'email-service': { sendAdminNewOrderAlert: async () => {} },
    'supplier-router': { loadFulfillmentConfig: async () => ({ globalEnabled: false }) },
    'sms/shop-contacts': { addBuyerToShopContacts: async () => {} },
}
const load = (Module as any)._load
;(Module as any)._load = function (request: string, parent: any, isMain: boolean) {
    if (request === '@upstash/redis') return { Redis: FakeRedis }
    const inLib = request.startsWith('@/lib/') ? request.slice(6)
        : request.startsWith('./') && /[\\/]lib[\\/][^\\/]+$/.test(parent?.filename || '') ? request.slice(2) : null
    if (inLib && stubs[inLib]) return stubs[inLib]
    return load.apply(this, [request.startsWith('@/') ? path.join(ROOT, request.slice(2)) : request, parent, isMain])
}
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { POST } = require('@/app/api/shop/initialize/route')
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { processShopOrder } = require('@/lib/shop-order-processor')
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { loadShopOffers } = require('@/lib/shop-promo-offers')
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { savePromoRow } = require('@/lib/shop-promo-admin')

// Lead L (role price 4.50) sells at 6.00, sub S1 at 6.80, sub-of-sub S2 at 8.00.
const PKG = '11111111-1111-4111-8111-111111111111'
const SHELF: Row = { L: 6, S1: 6.8, S2: 8 }
const OWNERS: Row = { L: 'uL', S1: 'u1', S2: 'u2' }
const BASE: Record<string, number[]> = { L: [1.5], S1: [0.8, 1.5], S2: [1.2, 0.8, 1.5] }

function seed(fee = 0, promo: Row = {}) {
    breakRedemptionReads = false; gatewayOk = true
    charges.length = 0; issues.length = 0; meta.clear()
    const ids = Object.keys(SHELF)
    tables = {
        users: ids.map((s) => ({ id: OWNERS[s], role: 'customer' })),
        shop_profiles: ids.map((s) => ({ id: s, shop_slug: `shop-${s.toLowerCase()}`, shop_name: s, owner_id: OWNERS[s], approval_status: 'approved', is_active: true, paystack_fee_percent: fee, fulfillment_mode: 'auto', owner: { role: 'customer', email: 'x@y.z' } })),
        sub_agents: [{ id: 'm1', user_id: 'u1', upline_shop_id: 'L', status: 'active', depth: 1 }, { id: 'm2', user_id: 'u2', upline_shop_id: 'S1', status: 'active', depth: 2 }],
        data_packages: [{ id: PKG, network: 'MTN', size: '1GB', price: 4.5, agent_price: 4.3, dealer_price: 4.2, cost_price: 4, is_available: true }],
        shop_pricing: ids.map((s) => ({ shop_id: s, package_id: PKG, selling_price: SHELF[s], sub_price: null })),
        shop_global_settings: [],
        admin_settings: [{ key: 'active_payment_provider_shop', value: 'paystack_momo' }, { key: 'storefront_promo_enabled', value: true }],
        shop_promo_codes: ids.map((s) => ({ id: `p-${s}`, shop_id: s, code: 'XMAS5', discount_type: 'percent', discount_value: 5, max_discount: null, starts_at: null, ends_at: null, max_uses: null, per_customer_limit: null, package_ids: null, is_active: true, ...promo })),
        shop_promo_redemptions: [], shop_orders: [], orders: [], security_events: [],
    }
}
const buy = async (shop: string, extra: Row = {}) => {
    const res = await POST(new Request('https://x.test/api/shop/initialize', {
        method: 'POST',
        body: JSON.stringify({ shopSlug: `shop-${shop.toLowerCase()}`, packageId: PKG, guestPhone: '0241234567', payerPhone: '0551234567', payerNetwork: 'MTN', promoCode: 'xmas5', ...extra }),
    }))
    return { status: res.status, body: await res.json() }
}
const settle = (ref: string) => processShopOrder(ref, meta.get(ref), Math.round(charges.find((c) => c.reference === ref).amountGhs * 100), 'x')
const r2 = (n: number) => Math.round(n * 100) / 100

let passed = 0, failed = 0
const check = (name: string, ok: boolean, detail: any = '') => {
    console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `\n          ${JSON.stringify(detail)}`}`)
    ok ? passed++ : failed++
}

async function main() {
    const quiet = [console.log, console.warn, console.error]
    const mute = () => { console.log = console.warn = console.error = () => {} }
    const loud = () => { [console.log, console.warn, console.error] = quiet as any }

    for (const shop of ['L', 'S1', 'S2']) {
        for (const fee of [0, 1.95, 3, 7.5]) {
            for (const promo of [{}, { discount_type: 'fixed', discount_value: 50 }, null]) {
                seed(fee, promo || {})
                mute()
                const r = await buy(shop, promo ? {} : { promoCode: undefined })
                const s = r.status === 200 ? await settle(r.body.reference) : null
                loud()
                const o = tables.shop_orders[0]
                const sellerBase = BASE[shop][0]
                const wanted = !promo ? 0 : promo.discount_type ? r2(sellerBase - 0.01) : Math.floor(SHELF[shop] * 5 + 1e-6) / 100
                const legs = o ? [o.profit, o.parent_profit, o.grandparent_profit].slice(0, BASE[shop].length) : []
                const net = r2(SHELF[shop] - wanted)
                const ok = s?.success && o.selling_price === net
                    && charges[0].amountGhs === r2(net + Math.round(net * fee) / 100)
                    && JSON.stringify(legs) === JSON.stringify([r2(sellerBase - wanted), ...BASE[shop].slice(1)])
                    && r2(legs.reduce((a, b) => a + b, 0) + 4.5) === net
                    && tables.orders[0].price === net
                    && tables.shop_promo_redemptions.filter((x) => x.status === 'used').length === (promo ? 1 : 0)
                check(`${shop}, fee ${fee}%, ${!promo ? 'no code' : promo.discount_type ? 'huge fixed code' : '5% code'}: pays ${net}, legs ${legs.join('/')}`, !!ok, { r, s, o, charge: charges[0] })
            }
        }
    }

    const scenario = async (name: string, fn: () => Promise<[boolean, any]>) => {
        mute()
        let out: [boolean, any]
        try { out = await fn() } catch (e: any) { out = [false, e?.stack] }
        loud(); check(name, out[0], out[1])
    }
    console.log('')
    await scenario('code switched off after payment started: order still created at the promised price', async () => {
        seed(); const r = await buy('L')
        tables.shop_promo_codes.forEach((p) => { p.is_active = false })
        const s = await settle(r.body.reference)
        return [s.success && tables.shop_orders[0].selling_price === 5.7, s]
    })
    await scenario('released hold, paid late: order created and the use counted', async () => {
        seed(); const r = await buy('L')
        tables.shop_promo_redemptions[0].status = 'released'
        const s = await settle(r.body.reference)
        return [s.success && tables.shop_promo_redemptions[0].status === 'used', s]
    })
    await scenario('settled twice: one order, one use', async () => {
        seed(); const r = await buy('L')
        await settle(r.body.reference); const s = await settle(r.body.reference)
        return [s.isDuplicate === true && tables.shop_orders.length === 1 && tables.shop_promo_redemptions.length === 1, s]
    })
    await scenario('lookup failure is retryable, then settles', async () => {
        seed(); const r = await buy('L')
        breakRedemptionReads = true; const a = await settle(r.body.reference)
        breakRedemptionReads = false; const b = await settle(r.body.reference)
        return [!a.success && a.error === 'Promo discount could not be read' && !tables.security_events.length && b.success, { a, b }]
    })
    await scenario('discount written into metadata by hand is ignored', async () => {
        seed(); const r = await buy('L', { promoCode: undefined })
        Object.assign(meta.get(r.body.reference), { promo_discount: 5, promo_code: 'FAKE', selling_price: 1 })
        const s = await processShopOrder(r.body.reference, meta.get(r.body.reference), 100, 'x')
        return [!s.success && s.error === 'Payment amount mismatch', s]
    })
    await scenario('gateway refuses: the hold is given back', async () => {
        seed(); gatewayOk = false; const r = await buy('L')
        return [r.status === 502 && tables.shop_promo_redemptions[0].status === 'released', r]
    })
    for (const [name, promo, extra, reason] of [
        ['wrong code', {}, { promoCode: 'NOPE99' }, 'not_found'],
        ['expired code', { ends_at: '2020-01-01T00:00:00Z' }, {}, 'expired'],
        ['code for another bundle', { package_ids: ['zzz'] }, {}, 'wrong_package'],
    ] as any[]) {
        await scenario(`${name}: refused before any charge`, async () => {
            seed(0, promo); const r = await buy('L', extra)
            return [r.status === 409 && r.body.reason === reason && !charges.length, r]
        })
    }
    await scenario('last use taken: next buyer refused before any charge', async () => {
        seed(0, { max_uses: 1 }); await buy('L')
        const r = await buy('L', { payerPhone: '0209999999', payerNetwork: 'Telecel' })
        return [r.status === 409 && r.body.reason === 'used_up' && charges.length === 1, r]
    })
    await scenario('admin switch off: codes refused, normal sale unaffected', async () => {
        seed(); tables.admin_settings[1].value = false
        const a = await buy('L'); const b = await buy('L', { promoCode: undefined })
        return [a.status === 409 && a.body.reason === 'unavailable' && b.status === 200, { a, b }]
    })

    // --- Offers on the shop's normal link ---
    const offersFor = (shop: string) => {
        tables.shop_pricing.forEach((p) => { p.pkg = tables.data_packages[0] })
        return loadShopOffers(db, tables.shop_profiles.find((x) => x.id === shop))
    }
    for (const shop of ['L', 'S1', 'S2']) {
        for (const promo of [{}, { discount_type: 'fixed', discount_value: 50 }]) {
            await scenario(`${shop}: the price shown on the shop is the price charged (${promo.discount_type ?? 'percent'})`, async () => {
                seed(0, { show_on_shop: true, ...promo })
                const shown = (await offersFor(shop)).byPackage[PKG]
                const r = await buy(shop, { promoCode: shown?.code, promoPrice: shown?.netPrice })
                const s = await settle(r.body.reference)
                return [shown.netPrice < SHELF[shop] && charges[0].amountGhs === shown.netPrice && s.success, { shown, r, s }]
            })
        }
    }
    await scenario('the best of several codes wins the bundle', async () => {
        seed(0, { show_on_shop: true })
        tables.shop_promo_codes.push({ ...tables.shop_promo_codes[0], id: 'p-big', code: 'BIG10', discount_value: 10 })
        const o = await offersFor('L')
        return [o.byPackage[PKG].code === 'BIG10' && o.offers.length === 1, o]
    })
    for (const [name, promo] of [
        ['private code', { show_on_shop: false }], ['column not there yet', {}],
        ['paused', { show_on_shop: true, is_active: false }],
        ['ended', { show_on_shop: true, ends_at: '2020-01-01T00:00:00Z' }],
        ['not started', { show_on_shop: true, starts_at: '2999-01-01T00:00:00Z' }],
        ['another bundle', { show_on_shop: true, package_ids: ['zzz'] }],
    ] as any[]) {
        await scenario(`${name}: not shown on the shop`, async () => {
            seed(0, promo); const o = await offersFor('L')
            return [!o.offers.length && !Object.keys(o.byPackage).length, o]
        })
    }
    await scenario('fully used: not shown on the shop', async () => {
        seed(0, { show_on_shop: true, max_uses: 1 }); const r = await buy('L'); await settle(r.body.reference)
        const o = await offersFor('L')
        return [!o.offers.length, o]
    })
    await scenario('offer got smaller while the page was open: refused before any charge', async () => {
        seed(0, { show_on_shop: true }); const r = await buy('L', { promoPrice: 5 })
        return [r.status === 409 && r.body.reason === 'changed' && !charges.length && !tables.shop_promo_redemptions.length, r]
    })
    await scenario('codes can be saved before the new column exists, other errors are not retried', async () => {
        const tries: Row[] = []
        const a = await savePromoRow({ code: 'A', show_on_shop: true }, async (row: Row) => { tries.push(row); return 'show_on_shop' in row ? { data: null, error: { code: 'PGRST204' } } : { data: { id: 1 }, error: null } })
        let n = 0
        const b = await savePromoRow({ code: 'A', show_on_shop: true }, async () => { n++; return { data: null, error: { code: '23505' } } })
        return [a.data?.id === 1 && tries.length === 2 && b.error.code === '23505' && n === 1, { a, b, n }]
    })

    console.log(`\n${passed} passed, ${failed} failed`)
    process.exit(failed ? 1 : 0)
}
main()
