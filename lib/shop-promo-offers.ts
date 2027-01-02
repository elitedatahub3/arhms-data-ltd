/**
 * The offers on a shop's normal link. Every bundle gets the best live code its
 * owner chose to show, and the storefront applies it without anyone typing.
 *
 * Display only: /api/shop/initialize prices the code again before charging.
 */
import { listPromoBundles, type PromoBundle, type PromoShop } from './shop-promo-admin'
import { computePromoDiscount, type PromoDiscountType } from './shop-promo-rules'

export interface BundleOffer { code: string; discount: number; netPrice: number }
export interface ShopOffer {
    code: string
    type: PromoDiscountType
    value: number
    starts_at: string | null
    ends_at: string | null
    package_ids: string[] | null
}
export interface ShopOffers { offers: ShopOffer[]; byPackage: Record<string, BundleOffer> }

export const NO_OFFERS: ShopOffers = { offers: [], byPackage: {} }

/** Pure: the best code for each bundle, and the codes that won at least one. */
export function pickOffers(codes: any[], bundles: PromoBundle[], now: number): ShopOffers {
    const live = codes.filter((c) =>
        c.is_active && c.show_on_shop === true
        && !(c.starts_at && Date.parse(c.starts_at) > now)
        && !(c.ends_at && Date.parse(c.ends_at) <= now))
    const byPackage: Record<string, BundleOffer> = {}
    for (const b of bundles) {
        for (const c of live) {
            if (c.package_ids && !c.package_ids.includes(b.id)) continue
            const r = computePromoDiscount(
                { type: c.discount_type, value: Number(c.discount_value), maxDiscount: c.max_discount == null ? null : Number(c.max_discount) },
                b.price, b.profit
            )
            if (r.discount > (byPackage[b.id]?.discount ?? 0)) byPackage[b.id] = { code: c.code, discount: r.discount, netPrice: r.netPrice }
        }
    }
    const winners = new Set(Object.values(byPackage).map((o) => o.code))
    return {
        offers: live.filter((c) => winners.has(c.code)).map((c) => ({
            code: c.code, type: c.discount_type, value: Number(c.discount_value),
            starts_at: c.starts_at, ends_at: c.ends_at, package_ids: c.package_ids,
        })),
        byPackage,
    }
}

/** Never throws: a problem here hides the offers, it must not take a shop down. */
export async function loadShopOffers(db: any, shop: PromoShop): Promise<ShopOffers> {
    try {
        // Fails until migration 20270102010000 has run, which reads as "no offers".
        const { data, error } = await db
            .from('shop_promo_codes')
            .select('id, code, discount_type, discount_value, max_discount, starts_at, ends_at, max_uses, package_ids, is_active, show_on_shop')
            .eq('shop_id', shop.id)
            .eq('is_active', true)
            .eq('show_on_shop', true)
            .order('created_at', { ascending: false })
        if (error || !data?.length) return NO_OFFERS

        const limited = data.filter((c: any) => c.max_uses != null)
        const counts = await Promise.all(limited.map((c: any) => db
            .from('shop_promo_redemptions').select('id', { count: 'exact', head: true }).eq('promo_id', c.id).eq('status', 'used')))
        const spent = new Set(limited.filter((c: any, i: number) => (counts[i].count ?? 0) >= c.max_uses).map((c: any) => c.id))
        const codes = data.filter((c: any) => !spent.has(c.id))
        if (!codes.length) return NO_OFFERS
        return pickOffers(codes, await listPromoBundles(db, shop), Date.now())
    } catch (e) {
        console.error('[ShopPromo] offers failed:', shop.id, e)
        return NO_OFFERS
    }
}
