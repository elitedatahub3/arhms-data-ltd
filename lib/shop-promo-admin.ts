/**
 * The owner's side of promo codes: who is asking, what they may save, and what
 * each bundle earns them (so the page can show what a code really costs).
 */
import { createRouteHandlerClient } from './supabase-server'
import { createServerClient } from './supabase'
import { ownerCostPrice } from './shop-price-limits'
import { resolveSubAgentContext } from './sub-agents'
import { normalisePromoCode, PROMO_CODE_PATTERN } from './shop-promo-rules'

export const MAX_CODES_PER_SHOP = 50

export interface PromoShop {
    id: string
    shop_name: string
    shop_slug: string
    brand_color: string | null
    owner_id: string
}

/** The signed-in user's OWN shop. A sub-agent's storefront is a row they own. */
export async function loadPromoShop(): Promise<
    { ok: true; db: any; shop: PromoShop } | { ok: false; error: string; status: number }
> {
    const session = await createRouteHandlerClient()
    const { data: { user } } = await session.auth.getUser()
    if (!user) return { ok: false, error: 'Please sign in again', status: 401 }

    const db = createServerClient() as any
    const { data: shop } = await db
        .from('shop_profiles')
        .select('id, shop_name, shop_slug, brand_color, owner_id')
        .eq('owner_id', user.id)
        .maybeSingle()
    if (!shop) return { ok: false, error: 'Set up your shop first, then create promo codes', status: 404 }
    return { ok: true, db, shop }
}

export interface PromoBundle {
    id: string
    network: string
    size: string
    price: number
    /** What the seller keeps at full price. */
    profit: number
}

/** Every bundle the shop sells, with the seller's own profit on it. */
export async function listPromoBundles(db: any, shop: PromoShop): Promise<PromoBundle[]> {
    const [{ data: rows }, { data: owner }, context] = await Promise.all([
        db.from('shop_pricing')
            .select('package_id, selling_price, pkg:data_packages!inner(network, size, price, agent_price, dealer_price, is_available)')
            .eq('shop_id', shop.id),
        db.from('users').select('role').eq('id', shop.owner_id).maybeSingle(),
        resolveSubAgentContext(db, shop.owner_id),
    ])
    const sold = ((rows || []) as any[]).filter((r) => r.pkg?.is_available && Number(r.selling_price) > 0)

    // A sub pays their direct upline's price (lib/pricing/chain-cost.ts).
    const uplinePrice = new Map<string, number>()
    const upline = context.isSub ? context.chain[0] : null
    if (upline) {
        const { data } = await db.from('shop_pricing').select('package_id, selling_price, sub_price').eq('shop_id', upline.shopId)
        for (const r of (data || []) as any[]) uplinePrice.set(r.package_id, Number(r.sub_price ?? r.selling_price))
    }

    return sold
        .map((r) => {
            const price = Number(r.selling_price)
            const cost = uplinePrice.get(r.package_id) ?? ownerCostPrice(r.pkg, owner?.role)
            return {
                id: r.package_id,
                network: r.pkg.network,
                size: r.pkg.size,
                price,
                profit: Math.max(0, Math.round((price - cost) * 100) / 100),
            }
        })
        .sort((a, b) => a.network.localeCompare(b.network) || a.price - b.price)
}

/**
 * Runs a save, and once more without show_on_shop if the database does not have
 * that column yet (migration 20270102010000), so codes can still be made.
 */
export async function savePromoRow(
    row: Record<string, unknown>,
    save: (row: Record<string, unknown>) => PromiseLike<{ data: any; error: any }>
): Promise<{ data: any; error: any }> {
    const first = await save(row)
    if (!['PGRST204', '42703'].includes(String(first.error?.code ?? '')) || !('show_on_shop' in row)) return first
    const { show_on_shop: _unsaved, ...rest } = row
    return save(rest)
}

const isMissing = (v: unknown) => v === undefined || v === null || v === ''

/**
 * Checks a create or edit. `forCreate` also reads the code, which is fixed once
 * made: links and texts already carry it.
 */
export function parsePromoInput(
    body: any,
    forCreate: boolean
): { ok: true; row: Record<string, unknown> } | { ok: false; error: string } {
    const bad = (error: string) => ({ ok: false as const, error })
    const row: Record<string, unknown> = {}

    if (forCreate) {
        const code = normalisePromoCode(body.code)
        if (!PROMO_CODE_PATTERN.test(code)) return bad('Use 3 to 15 letters and numbers for the code, for example XMAS5')
        row.code = code
    }

    const type = body.discount_type
    if (type !== 'percent' && type !== 'fixed') return bad('Choose a percentage or an amount off')
    const value = Math.round(Number(body.discount_value) * 100) / 100
    if (!(value > 0)) return bad('Enter a discount above zero')
    if (type === 'percent' && value > 100) return bad('A percentage cannot be more than 100')
    if (type === 'fixed' && value > 1000) return bad('That amount is too large')
    row.discount_type = type
    row.discount_value = value

    row.max_discount = null
    if (type === 'percent' && !isMissing(body.max_discount)) {
        const max = Math.round(Number(body.max_discount) * 100) / 100
        if (!(max > 0)) return bad('Enter the most you want to give off, or leave it empty')
        row.max_discount = max
    }

    for (const [key, label] of [['starts_at', 'start'], ['ends_at', 'end']] as const) {
        if (isMissing(body[key])) { row[key] = null; continue }
        const at = Date.parse(String(body[key]))
        if (Number.isNaN(at)) return bad(`Choose a valid ${label} date`)
        row[key] = new Date(at).toISOString()
    }
    if (row.starts_at && row.ends_at && String(row.ends_at) <= String(row.starts_at)) return bad('The end date must be after the start date')
    if (forCreate && row.ends_at && Date.parse(String(row.ends_at)) <= Date.now()) return bad('Choose an end date in the future')

    for (const key of ['max_uses', 'per_customer_limit'] as const) {
        if (isMissing(body[key])) { row[key] = null; continue }
        const n = Number(body[key])
        if (!Number.isInteger(n) || n < 1 || n > 1_000_000) return bad('Limits must be whole numbers of 1 or more')
        row[key] = n
    }

    row.show_on_shop = body.show_on_shop !== false

    row.package_ids = null
    if (Array.isArray(body.package_ids)) {
        const ids = [...new Set(body.package_ids.map(String))] as string[]
        if (!ids.length) return bad('Choose at least one bundle, or use all bundles')
        if (ids.length > 500 || ids.some((id) => !/^[0-9a-f-]{36}$/i.test(id))) return bad('Choose bundles from the list')
        row.package_ids = ids
    }
    return { ok: true, row }
}
