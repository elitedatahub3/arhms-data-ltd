import { NextRequest, NextResponse } from 'next/server'
import { loadPromoShop, parsePromoInput, savePromoRow } from '@/lib/shop-promo-admin'

type Params = { params: Promise<{ id: string }> }

/** Pause or resume with { is_active }, or save an edit with the full form. */
export async function PATCH(request: NextRequest, { params }: Params) {
    const ctx = await loadPromoShop()
    if (ctx.ok === false) return NextResponse.json({ error: ctx.error }, { status: ctx.status })
    const { id } = await params
    const body = await request.json().catch(() => ({}))

    let patch: Record<string, unknown>
    if (typeof body.is_active === 'boolean') {
        patch = { is_active: body.is_active }
    } else {
        const parsed = parsePromoInput(body, false)
        if (parsed.ok === false) return NextResponse.json({ error: parsed.error }, { status: 400 })
        patch = parsed.row
    }

    const { data, error } = await savePromoRow(patch, (row) => ctx.db
        .from('shop_promo_codes')
        .update({ ...row, updated_at: new Date().toISOString() })
        .eq('id', id)
        .eq('shop_id', ctx.shop.id)
        .select('id')
        .maybeSingle())
    if (error) {
        console.error('[ShopPromos] update failed:', error.message)
        return NextResponse.json({ error: 'The code could not be saved. Try again.' }, { status: 500 })
    }
    if (!data) return NextResponse.json({ error: 'That code was not found' }, { status: 404 })
    return NextResponse.json({ success: true })
}

/** Only a code nobody has used. The database refuses the rest (foreign key). */
export async function DELETE(_request: NextRequest, { params }: Params) {
    const ctx = await loadPromoShop()
    if (ctx.ok === false) return NextResponse.json({ error: ctx.error }, { status: ctx.status })
    const { id } = await params

    const { error } = await ctx.db.from('shop_promo_codes').delete().eq('id', id).eq('shop_id', ctx.shop.id)
    if (error?.code === '23503') {
        return NextResponse.json({ error: 'Customers have used this code, so it cannot be deleted. Pause it instead.' }, { status: 409 })
    }
    if (error) {
        console.error('[ShopPromos] delete failed:', error.message)
        return NextResponse.json({ error: 'The code could not be deleted. Try again.' }, { status: 500 })
    }
    return NextResponse.json({ success: true })
}
