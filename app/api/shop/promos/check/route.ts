import { NextRequest, NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase'
import { isPromoSwitchOn, promoLimitProblem, quotePromo, PROMO_SWITCH_KEY } from '@/lib/shop-promo'
import { PROMO_MESSAGES, type PromoReason } from '@/lib/shop-promo-rules'

const refuse = (reason: PromoReason) => NextResponse.json({ ok: false, reason, error: PROMO_MESSAGES[reason] })

/**
 * Storefront price preview for guests. Holds nothing: /api/shop/initialize prices
 * the code again and holds a use. Rate limited by IP in middleware.ts.
 */
export async function POST(request: NextRequest) {
    try {
        const { shopSlug, packageId, code, phone } = await request.json().catch(() => ({} as any))
        if (typeof shopSlug !== 'string' || typeof packageId !== 'string' || !/^[0-9a-f-]{36}$/i.test(packageId)) {
            return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
        }

        const db = createServerClient() as any
        const [{ data: setting }, { data: shop }, { data: pkg }] = await Promise.all([
            db.from('admin_settings').select('value').eq('key', PROMO_SWITCH_KEY).maybeSingle(),
            db.from('shop_profiles')
                .select('id, owner_id, approval_status, is_active, owner:users!shop_profiles_owner_id_fkey(role)')
                .eq('shop_slug', shopSlug)
                .maybeSingle(),
            db.from('data_packages').select('price, agent_price, dealer_price').eq('id', packageId).eq('is_available', true).maybeSingle(),
        ])
        if (!isPromoSwitchOn(setting?.value)) return refuse('unavailable')
        if (!shop || shop.approval_status !== 'approved' || !shop.is_active) return refuse('unavailable')

        const { data: price } = await db
            .from('shop_pricing').select('selling_price').eq('shop_id', shop.id).eq('package_id', packageId).maybeSingle()
        if (!pkg || !price) return refuse('wrong_package')

        const sellingPrice = Number(price.selling_price)
        const quote = await quotePromo(db, {
            shopId: shop.id, ownerId: shop.owner_id, ownerRole: shop.owner?.role || 'customer',
            packageId, pkg, sellingPrice, code,
        })
        if (quote.ok === false) return refuse(quote.reason)

        const payer = typeof phone === 'string' && /^(0\d{9}|233\d{9})$/.test(phone.replace(/\s+/g, '')) ? phone : null
        const limit = await promoLimitProblem(db, quote.promo, payer)
        if (limit) return refuse(limit)

        return NextResponse.json({
            ok: true, code: quote.promo.code, discount: quote.discount, netPrice: quote.netPrice, originalPrice: sellingPrice,
        })
    } catch (error) {
        console.error('[ShopPromoCheck] Error:', error)
        return NextResponse.json({ error: 'The code could not be checked. Try again.' }, { status: 500 })
    }
}
