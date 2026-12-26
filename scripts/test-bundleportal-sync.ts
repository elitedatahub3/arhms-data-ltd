/**
 * BundlePortal sync: a big backlog must be checked in full, and one bad history
 * page must not end the scan. All network traffic is faked.
 *
 * Run:
 *   TS_NODE_COMPILER_OPTIONS='{"module":"commonjs","moduleResolution":"node"}' \
 *     npx ts-node --transpile-only scripts/test-bundleportal-sync.ts
 */
process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://db.test'
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service'
process.env.BUNDLEPORTAL_API_KEY = 'bp_test'

import assert from 'node:assert/strict'
import Module from 'module'
import path from 'path'

const REPO_ROOT = path.resolve(__dirname, '..')
const originalLoad = (Module as any)._load
;(Module as any)._load = function (request: string, parent: unknown, isMain: boolean) {
    const target = request.startsWith('@/') ? path.join(REPO_ROOT, request.slice(2)) : request
    return originalLoad.apply(this, [target, parent, isMain])
}

const now = Date.now()
// 220 stuck orders, oldest first. The oldest 60 are still processing at the
// supplier; the newer 160 are delivered.
const orders = Array.from({ length: 220 }, (_, i) => ({
    id: `order-${i}`, shop_order_id: null, status: 'processing', supplier_status: i < 50 ? 'processing' : null,
    created_at: new Date(now - (220 - i) * 60_000).toISOString(), phone_number: '0240000000', size: '1GB',
}))
const history = [...orders].reverse().map((o) => ({
    order_id: o.id, type: 'order', created_at: o.created_at,
    status: Number(o.id.slice(6)) < 60 ? 'processing' : 'completed',
}))

let failNext = 0
let labelWrites = 0
const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

globalThis.fetch = (async (input: any, init: any = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url ?? String(input))
    if (url.host !== 'db.test') {
        const body = JSON.parse(init.body)
        assert.equal(body.action, 'get_transactions')
        if (body.offset === 100 && failNext > 0) { failNext--; return json({ success: false, message: 'busy' }, 503) }
        return json({ success: true, data: { transactions: history.slice(body.offset, body.offset + 50), count: 50, limit: 50 } })
    }
    const method = init.method ?? 'GET'
    if (!url.pathname.endsWith('/orders')) return json([])
    const eq = (k: string) => url.searchParams.get(k)?.replace(/^eq\./, '')
    if (method === 'GET') {
        const limit = Number(url.searchParams.get('limit') ?? 1000)
        return json(orders.filter((o) => o.status === eq('status')).slice(0, limit))
    }
    const patch = JSON.parse(init.body)
    if ('supplier_status' in patch && patch.supplier_status) labelWrites++
    const inList = url.searchParams.get('id')?.match(/^in\.\((.*)\)$/)?.[1].split(',').map((s) => s.replace(/"/g, ''))
    for (const o of orders) {
        if (inList ? !inList.includes(o.id) : o.id !== eq('id')) continue
        if (eq('status') && o.status !== eq('status')) continue
        Object.assign(o, patch)
    }
    return new Response(null, { status: 204 })
}) as any

async function main() {
    const { reconcileBundlePortalOrders } = await import('../lib/bundleportal-reconcile')
    failNext = 1
    const res = await reconcileBundlePortalOrders()
    const done = orders.filter((o) => o.status === 'completed').length
    assert.equal(done, 160, `every delivered order completes in one run (got ${done})`)
    assert.equal(orders.filter((o) => o.status === 'processing').length, 60, 'undelivered orders stay processing')
    assert.deepEqual(res.errors, [], 'one bad page does not cut the scan short')
    assert.equal(labelWrites, 10, 'unchanged supplier labels are not rewritten')

    // A supplier that stays down still ends the run cleanly.
    failNext = 99
    const down = await reconcileBundlePortalOrders()
    assert.ok(down.errors.some((e) => e.includes('history scan incomplete (fetch_failed')), 'persistent failure is reported')
    assert.equal(orders.filter((o) => o.status === 'failed').length, 0, 'nothing is failed because of an outage')
    console.log('PASS bundleportal sync')
}
main().catch((e) => { console.error('FAIL', e.message); process.exit(1) })
