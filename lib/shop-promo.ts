/**
 * Shop promo codes against the database: quoting, holding, and reading back at
 * settlement. The arithmetic is lib/shop-promo-rules.ts.
 *
 * Every function takes a service-role client; browsers have no access to the
 * promo tables (migration 20270102000000_shop_promo_codes.sql).
 */
import { ownerCostPrice } from './shop-price-limits'
import { resolveSubAgentContext } from './sub-agents'
import { resolveChainCosts, splitChainProfit } from './pricing/chain-cost'
import { computePromoDiscount, normalisePromoCode, PROMO_CODE_PATTERN, type PromoReason } from './shop-promo-rules'

export const PROMO_SWITCH_KEY = 'storefront_promo_enabled'

export interface PromoRow {
    id: string
    shop_id: string
    code: string
    discount_type: 'percent' | 'fixed'
    discount_value: number | string
    max_discount: number | string | null
    starts_at: string | null
    ends_at: string | null
    max_uses: number | null
    per_customer_limit: number | null
    package_ids: string[] | null
    is_active: boolean
}

export interface PromoRedemption {
    reference: string
    shop_id: string
    package_id: string
    original_price: number | string
    discount: number | string
    status: 'held' | 'used' | 'released'
}

type PackageCosts = { price: any; agent_price?: any; dealer_price?: any }

export type PromoQuote =
    | { ok: true; promo: PromoRow; discount: number; netPrice: number; capped: boolean }
    | { ok: false; reason: PromoReason }

/** The promo tables do not exist yet, so no code can ever have been used. */
function isSchemaMissing(error: any): boolean {
    return ['42P01', 'PGRST205'].includes(String(error?.code ?? ''))
}

/** admin_settings.value is JSONB: the switch can read back as true or "true". */
export function isPromoSwitchOn(value: unknown): boolean {
    return String(value ?? '').replace(/^"+|"+$/g, '') === 'true'
}

/** 233XXXXXXXXX, the one form a customer is counted under. */
export function promoPhoneKey(phone: string): string {
    const digits = phone.replace(/\D/g, '')
    return digits.startsWith('0') ? `233${digits.slice(1)}` : digits
}

/**
 * The seller's own profit on one bundle at full price, split exactly as
 * lib/shop-order-processor.ts splits it: a sub pays their upline's price, a
 * Lead pays their role price.
 */
export async function sellerProfitFor(
    db: any,
    params: { ownerId: string; ownerRole: string; packageId: string; pkg: PackageCosts; sellingPrice: number }
): Promise<number> {
    const { ownerId, ownerRole, packageId, pkg, sellingPrice } = params
    const context = await resolveSubAgentContext(db, ownerId)

    if (context.isSub && context.chain.length > 0) {
        const levels = await resolveChainCosts(db, context.chain, packageId, {
            price: Number(pkg.price) || 0,
            agentPrice: pkg.agent_price != null ? Number(pkg.agent_price) : null,
            dealerPrice: pkg.dealer_price != null ? Number(pkg.dealer_price) : null,
        })
        const split = splitChainProfit(sellingPrice, levels)
        if (split) return split.sellerProfit
    }
    return Math.round((sellingPrice - ownerCostPrice(pkg, ownerRole)) * 100) / 100
}

/** Prices a code against one bundle. Limits are enforced by reservePromo(). */
export async function quotePromo(
    db: any,
    params: {
        shopId: string; ownerId: string; ownerRole: string
        packageId: string; pkg: PackageCosts; sellingPrice: number; code: unknown
    }
): Promise<PromoQuote> {
    const code = normalisePromoCode(params.code)
    if (!PROMO_CODE_PATTERN.test(code)) return { ok: false, reason: 'not_found' }

    const { data: promo, error } = await db
        .from('shop_promo_codes')
        .select('id, shop_id, code, discount_type, discount_value, max_discount, starts_at, ends_at, max_uses, per_customer_limit, package_ids, is_active')
        .eq('shop_id', params.shopId)
        .eq('code', code)
        .maybeSingle()
    if (error) {
        if (!isSchemaMissing(error)) console.error('[ShopPromo] lookup failed:', error.message)
        return { ok: false, reason: 'unavailable' }
    }
    if (!promo) return { ok: false, reason: 'not_found' }

    const row = promo as PromoRow
    const now = Date.now()
    if (!row.is_active) return { ok: false, reason: 'inactive' }
    if (row.starts_at && Date.parse(row.starts_at) > now) return { ok: false, reason: 'not_started' }
    if (row.ends_at && Date.parse(row.ends_at) <= now) return { ok: false, reason: 'expired' }
    if (row.package_ids && !row.package_ids.includes(params.packageId)) return { ok: false, reason: 'wrong_package' }

    const result = computePromoDiscount(
        { type: row.discount_type, value: Number(row.discount_value), maxDiscount: row.max_discount == null ? null : Number(row.max_discount) },
        params.sellingPrice,
        await sellerProfitFor(db, params)
    )
    if (result.discount <= 0) return { ok: false, reason: 'no_discount' }
    return { ok: true, promo: row, ...result }
}

/** Is the code already used up? For the preview only; reservePromo() decides. */
export async function promoLimitProblem(db: any, promo: PromoRow, phone: string | null): Promise<PromoReason | null> {
    if (promo.max_uses != null) {
        const { count } = await db
            .from('shop_promo_redemptions')
            .select('id', { count: 'exact', head: true })
            .eq('promo_id', promo.id)
            .eq('status', 'used')
        if ((count ?? 0) >= promo.max_uses) return 'used_up'
    }
    if (phone && promo.per_customer_limit != null) {
        const { count } = await db
            .from('shop_promo_redemptions')
            .select('id', { count: 'exact', head: true })
            .eq('promo_id', promo.id)
            .eq('customer_phone', promoPhoneKey(phone))
            .eq('status', 'used')
        if ((count ?? 0) >= promo.per_customer_limit) return 'customer_limit'
    }
    return null
}

/** Holds one use for 15 minutes. Must succeed before any payment prompt goes out. */
export async function reservePromo(
    db: any,
    params: { promoId: string; reference: string; phone: string; packageId: string; originalPrice: number; discount: number }
): Promise<{ ok: true } | { ok: false; reason: PromoReason }> {
    const { data, error } = await db.rpc('reserve_shop_promo', {
        p_promo_id: params.promoId,
        p_reference: params.reference,
        p_phone: promoPhoneKey(params.phone),
        p_package_id: params.packageId,
        p_original: params.originalPrice,
        p_discount: params.discount,
    })
    if (error) {
        console.error('[ShopPromo] reserve failed:', params.reference, error.message)
        return { ok: false, reason: 'unavailable' }
    }
    return data?.ok ? { ok: true } : { ok: false, reason: (data?.reason as PromoReason) || 'unavailable' }
}

/** Gives a held use back. The row stays: a prompt that was paid anyway still needs it. */
export async function releasePromo(db: any, reference: string): Promise<void> {
    try {
        await db.from('shop_promo_redemptions').update({ status: 'released' }).eq('reference', reference).eq('status', 'held')
    } catch (e) {
        console.error('[ShopPromo] release failed (hold expires on its own):', reference, e)
    }
}

/**
 * The discount promised on a payment, whatever has happened to the code since.
 *
 * `failed` means "could not find out", which must never be read as "no discount":
 * that would fail a correctly paid order on its amount, permanently.
 */
export async function getPromoByReference(
    db: any,
    reference: string
): Promise<{ redemption: PromoRedemption | null; failed: boolean }> {
    const { data, error } = await db
        .from('shop_promo_redemptions')
        .select('reference, shop_id, package_id, original_price, discount, status')
        .eq('reference', reference)
        .maybeSingle()
    if (error) {
        if (isSchemaMissing(error)) return { redemption: null, failed: false }
        console.error('[ShopPromo] redemption lookup failed:', reference, error.message)
        return { redemption: null, failed: true }
    }
    return { redemption: (data as PromoRedemption) ?? null, failed: false }
}

/** Counts the use. Never throws: this sits inside paid-order settlement. */
export async function markPromoUsed(db: any, reference: string, shopOrderId: string): Promise<void> {
    try {
        const { error } = await db
            .from('shop_promo_redemptions')
            .update({ status: 'used', used_at: new Date().toISOString(), shop_order_id: shopOrderId })
            .eq('reference', reference)
        if (error) console.error('[ShopPromo] could not count use:', reference, error.message)
    } catch (e) {
        console.error('[ShopPromo] could not count use:', reference, e)
    }
}
