/**
 * Promo code arithmetic and wording. Pure and import-free: the checkout route,
 * settlement, the owner's page and the tests all share it.
 *
 * The one rule that protects everybody: a discount comes out of the SELLER's
 * profit and always leaves at least one pesewa of it. Settlement rejects an
 * order with no profit, and by then the customer has already paid.
 */

export type PromoDiscountType = 'percent' | 'fixed'

export interface PromoDiscountRule {
    type: PromoDiscountType
    value: number
    /** GHS ceiling on a percentage. Null = none. */
    maxDiscount?: number | null
}

export interface PromoDiscount {
    /** GHS off. 0 means the code cannot be used on this bundle. */
    discount: number
    netPrice: number
    /** The seller's profit, not the code, decided the amount. */
    capped: boolean
}

export const PROMO_CODE_PATTERN = /^[A-Z0-9]{3,15}$/

export function normalisePromoCode(raw: unknown): string {
    return String(raw ?? '').replace(/\s+/g, '').toUpperCase()
}

const pesewas = (ghs: number) => Math.round(ghs * 100)

export function computePromoDiscount(
    rule: PromoDiscountRule,
    price: number,
    sellerProfit: number
): PromoDiscount {
    const pricePes = pesewas(price)
    const none = { discount: 0, netPrice: pricePes / 100, capped: false }
    if (!(pricePes > 0) || !(rule.value > 0) || !Number.isFinite(sellerProfit)) return none

    // Rounded down, in the seller's favour. The epsilon absorbs float noise such
    // as 28.999999999999996 for an exact 29.
    let wanted = rule.type === 'percent'
        ? Math.floor((pricePes * rule.value) / 100 + 1e-6)
        : pesewas(rule.value)
    if (rule.type === 'percent' && rule.maxDiscount != null && rule.maxDiscount > 0) {
        wanted = Math.min(wanted, pesewas(rule.maxDiscount))
    }

    const ceiling = pesewas(sellerProfit) - 1
    const applied = Math.max(0, Math.min(wanted, ceiling, pricePes - 1))
    if (applied <= 0) return none

    return { discount: applied / 100, netPrice: (pricePes - applied) / 100, capped: applied < wanted }
}

export type PromoReason =
    | 'unavailable' | 'not_found' | 'inactive' | 'not_started' | 'expired'
    | 'wrong_package' | 'used_up' | 'customer_limit' | 'no_discount'

/** What the buyer reads. Says what to do next where there is something to do. */
export const PROMO_MESSAGES: Record<PromoReason, string> = {
    unavailable: 'Promo codes are not available right now.',
    not_found: 'This shop has no code like that. Check the spelling.',
    inactive: 'This code is no longer active.',
    not_started: 'This code has not started yet.',
    expired: 'This code has expired.',
    wrong_package: 'This code does not work on this bundle. Try another bundle.',
    used_up: 'This code has been fully used.',
    customer_limit: 'You have already used this code.',
    no_discount: 'This code gives no discount on this bundle. Try another bundle.',
}
