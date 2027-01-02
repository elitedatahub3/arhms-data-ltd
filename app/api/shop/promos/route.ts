import { NextRequest, NextResponse } from 'next/server'
import { isPromoSwitchOn, PROMO_SWITCH_KEY } from '@/lib/shop-promo'
import { listPromoBundles, loadPromoShop, MAX_CODES_PER_SHOP, parsePromoInput, savePromoRow } from '@/lib/shop-promo-admin'

export const dynamic = 'force-dynamic'

/** Everything the Promo codes page shows: the codes, how each did, and the bundles. */
export async function GET() {
    const ctx = await loadPromoShop()
    if (ctx.ok === false) return NextResponse.json({ error: ctx.error }, { status: ctx.status })
    const { db, shop } = ctx

    const [codes, stats, setting, bundles] = await Promise.all([
        db.from('shop_promo_codes').select('*').eq('shop_id', shop.id).order('created_at', { ascending: false }),
        db.rpc('shop_promo_stats', { p_shop_id: shop.id }),
        db.from('admin_settings').select('value').eq('key', PROMO_SWITCH_KEY).maybeSingle(),
        listPromoBundles(db, shop),
    ])
    if (codes.error) {
        console.error('[ShopPromos] list failed:', codes.error.message)
        return NextResponse.json({ error: 'Your promo codes could not be loaded. Try again in a moment.' }, { status: 500 })
    }
    if (stats.error) console.error('[ShopPromos] stats failed:', stats.error.message)

    const none = { uses: 0, customers: 0, sales: 0, discount: 0 }
    return NextResponse.json({
        enabled: isPromoSwitchOn(setting.data?.value),
        shop: { name: shop.shop_name, slug: shop.shop_slug, brandColor: shop.brand_color },
        promos: (codes.data || []).map((p: any) => ({
            id: p.id,
            code: p.code,
            discount_type: p.discount_type,
            discount_value: Number(p.discount_value),
            max_discount: p.max_discount == null ? null : Number(p.max_discount),
            starts_at: p.starts_at,
            ends_at: p.ends_at,
            max_uses: p.max_uses,
            per_customer_limit: p.per_customer_limit,
            package_ids: p.package_ids,
            is_active: p.is_active,
            show_on_shop: p.show_on_shop === true,
            stats: { ...none, ...(stats.data?.[p.id] || {}) },
        })),
        bundles,
    })
}

export async function POST(request: NextRequest) {
    const ctx = await loadPromoShop()
    if (ctx.ok === false) return NextResponse.json({ error: ctx.error }, { status: ctx.status })
    const { db, shop } = ctx

    const parsed = parsePromoInput(await request.json().catch(() => ({})), true)
    if (parsed.ok === false) return NextResponse.json({ error: parsed.error }, { status: 400 })

    const { count } = await db.from('shop_promo_codes').select('id', { count: 'exact', head: true }).eq('shop_id', shop.id)
    if ((count ?? 0) >= MAX_CODES_PER_SHOP) {
        return NextResponse.json({ error: `A shop can have ${MAX_CODES_PER_SHOP} codes. Delete one you have not used.` }, { status: 400 })
    }

    const { data, error } = await savePromoRow(parsed.row, (row) =>
        db.from('shop_promo_codes').insert({ ...row, shop_id: shop.id }).select('id').single())
    if (error?.code === '23505') {
        return NextResponse.json({ error: `You already have a code called ${parsed.row.code}` }, { status: 409 })
    }
    if (error) {
        console.error('[ShopPromos] create failed:', error.message)
        return NextResponse.json({ error: 'The code could not be created. Try again.' }, { status: 500 })
    }
    return NextResponse.json({ id: data.id })
}
