// Run: npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { computePromoDiscount, normalisePromoCode, PROMO_CODE_PATTERN } from '../shop-promo-rules.ts'

const pct = (value: number, maxDiscount: number | null = null) => ({ type: 'percent' as const, value, maxDiscount })
const fixed = (value: number) => ({ type: 'fixed' as const, value })

test('10% off a GHS 6.00 bundle with GHS 1.50 profit', () => {
    assert.deepEqual(computePromoDiscount(pct(10), 6, 1.5), { discount: 0.6, netPrice: 5.4, capped: false })
})

test('a fixed amount comes straight off', () => {
    assert.deepEqual(computePromoDiscount(fixed(1), 20, 3), { discount: 1, netPrice: 19, capped: false })
})

test('the percentage ceiling applies, and is the code own limit, not a profit cap', () => {
    assert.deepEqual(computePromoDiscount(pct(50, 2), 100, 60), { discount: 2, netPrice: 98, capped: false })
})

test('a discount always leaves the seller one pesewa', () => {
    assert.deepEqual(computePromoDiscount(fixed(5), 6, 0.3), { discount: 0.29, netPrice: 5.71, capped: true })
    assert.deepEqual(computePromoDiscount(pct(100), 6, 1.5), { discount: 1.49, netPrice: 4.51, capped: true })
})

test('no usable profit means no discount', () => {
    for (const profit of [0.01, 0, -2, NaN]) {
        assert.equal(computePromoDiscount(fixed(1), 6, profit).discount, 0)
    }
})

test('percentages round down to a whole pesewa, without float drift', () => {
    assert.equal(computePromoDiscount(pct(10), 5.55, 3).discount, 0.55)
    assert.equal(computePromoDiscount(pct(29), 1, 0.9).discount, 0.29)
    assert.equal(computePromoDiscount(pct(5), 0.1, 0.05).discount, 0)
})

test('net + discount is always the shelf price, and profit always survives', () => {
    for (let price = 1; price <= 40; price += 0.37) {
        for (const value of [1, 7.5, 33, 100]) {
            const p = Math.round(price * 100) / 100
            const profit = Math.round(p * 20) / 100
            const r = computePromoDiscount(pct(value), p, profit)
            assert.equal(Math.round(r.netPrice * 100) + Math.round(r.discount * 100), Math.round(p * 100))
            assert.ok(Math.round(profit * 100) - Math.round(r.discount * 100) >= 1)
        }
    }
})

test('codes are read without caring about case or spaces', () => {
    assert.equal(normalisePromoCode(' xmas 5 '), 'XMAS5')
    assert.ok(PROMO_CODE_PATTERN.test('XMAS5'))
    for (const bad of ['', 'AB', 'HELLO-5', 'A'.repeat(16)]) assert.ok(!PROMO_CODE_PATTERN.test(bad))
})

test('start and end times: exact when given, the whole day when not', async () => {
    const { promoInstant, promoPicked, promoNote } = await import('../../components/shop/promos/promo-types.ts')
    assert.equal(promoInstant('2027-01-22', '18:00', 'end'), '2027-01-22T18:00:00Z')
    assert.equal(promoInstant('2027-01-22', '', 'end'), '2027-01-22T23:59:59Z')
    assert.equal(promoInstant('2027-01-22', '', 'start'), '2027-01-22T00:00:00Z')
    assert.equal(promoInstant('', '18:00', 'end'), null)
    // Opening and saving an edit must not move the time.
    const back = promoPicked('2027-01-22T18:00:00+00:00')
    assert.equal(promoInstant(back.date, back.time, 'end'), '2027-01-22T18:00:00Z')
    const now = Date.parse('2027-01-02T12:00:00Z')
    const note = (ends_at: string) => promoNote({ package_ids: null, starts_at: null, ends_at }, now)
    assert.equal(note('2027-01-22T18:00:00Z'), 'All bundles, until 22 Jan, 6:00 pm')
    assert.equal(note('2027-01-22T12:05:00Z'), 'All bundles, until 22 Jan, 12:05 pm')
    assert.equal(note('2027-01-22T23:59:59Z'), 'All bundles, until 22 Jan')
})
