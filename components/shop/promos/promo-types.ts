import type { PromoDiscountType } from '@/lib/shop-promo-rules'

export interface Promo {
    id: string
    code: string
    discount_type: PromoDiscountType
    discount_value: number
    max_discount: number | null
    starts_at: string | null
    ends_at: string | null
    max_uses: number | null
    per_customer_limit: number | null
    package_ids: string[] | null
    is_active: boolean
    stats: { uses: number; customers: number; sales: number; discount: number }
}

export interface PromoBundle { id: string; network: string; size: string; price: number; profit: number }
export interface PromoShopInfo { name: string; slug: string; brandColor: string | null }
export interface PromoPageData { enabled: boolean; shop: PromoShopInfo; promos: Promo[]; bundles: PromoBundle[] }

export type PromoState = 'live' | 'scheduled' | 'paused' | 'ended' | 'used_up'

export function promoState(p: Promo, now = Date.now()): PromoState {
    if (p.ends_at && Date.parse(p.ends_at) <= now) return 'ended'
    if (p.max_uses != null && p.stats.uses >= p.max_uses) return 'used_up'
    if (!p.is_active) return 'paused'
    if (p.starts_at && Date.parse(p.starts_at) > now) return 'scheduled'
    return 'live'
}

// Ghana keeps GMT all year, so the UTC date is the date the owner picked.
export const shortDate = (iso: string) =>
    new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })

export function promoNote(p: Pick<Promo, 'package_ids' | 'ends_at' | 'starts_at'>, now = Date.now()): string {
    const where = p.package_ids ? `${p.package_ids.length} bundle${p.package_ids.length === 1 ? '' : 's'}` : 'All bundles'
    if (p.starts_at && Date.parse(p.starts_at) > now) return `${where}, from ${shortDate(p.starts_at)}`
    return p.ends_at ? `${where}, until ${shortDate(p.ends_at)}` : where
}
