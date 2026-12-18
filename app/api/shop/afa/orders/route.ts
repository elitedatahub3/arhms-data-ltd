import { NextResponse } from 'next/server'
import { createRouteHandlerClient } from '@/lib/supabase-server'
import { createServerClient } from '@/lib/supabase'

export const dynamic = 'force-dynamic'

/**
 * GET: AFA registrations customers paid for on the signed-in user's storefront
 * (newest 100) and totals. Serves shop owners and sub-agents alike: a sub's
 * storefront is a shop_profiles row it owns.
 *
 * Only paid orders are listed — an unpaid checkout never entered the admin queue.
 * The applicant's ID number is masked here, on the server, so the full number
 * never reaches the browser; DOB, occupation and location are not selected.
 */
export async function GET() {
    const supabaseUser = await createRouteHandlerClient()
    const { data: { user } } = await supabaseUser.auth.getUser()
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const empty = { orders: 0, pending: 0, processing: 0, completed: 0, cancelled: 0, sales: 0, profit: 0 }

    const db = createServerClient() as any
    const { data: shop } = await db.from('shop_profiles').select('id').eq('owner_id', user.id).maybeSingle()
    if (!shop) return NextResponse.json({ orders: [], summary: empty })

    const { data, error } = await db
        .from('afa_orders')
        .select('reference_code, full_name, phone, region, id_type, id_number, ghana_card, status, payment_amount, shop_markup, created_at, updated_at')
        .eq('shop_id', shop.id)
        .eq('payment_status', 'completed')
        .order('created_at', { ascending: false })
        .limit(100)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })

    const summary = { ...empty }
    const orders = (data || []).map((o: any) => {
        const status = String(o.status || 'pending').toLowerCase()
        summary.orders++
        if (status === 'pending' || status === 'processing' || status === 'completed' || status === 'cancelled') {
            summary[status]++
        }
        summary.sales += Number(o.payment_amount || 0)
        if (status !== 'cancelled') summary.profit += Number(o.shop_markup || 0)

        return {
            reference_code: o.reference_code,
            full_name: o.full_name,
            phone: o.phone,
            region: o.region,
            id_type: o.id_type || 'Ghana Card',
            id_masked: maskId(o.id_number || o.ghana_card),
            status,
            price: Number(o.payment_amount || 0),
            profit: Number(o.shop_markup || 0),
            created_at: o.created_at,
            updated_at: o.updated_at,
        }
    })
    summary.sales = Math.round(summary.sales * 100) / 100
    summary.profit = Math.round(summary.profit * 100) / 100

    return NextResponse.json({ orders, summary })
}

function maskId(raw: unknown): string {
    const s = String(raw || '').replace(/[\s-]/g, '')
    if (!s) return '—'
    return `•••• ${s.slice(-4)}`
}
