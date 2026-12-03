import { normalizeGhanaPhone } from '@/lib/sms-service'
import { findSmsAccountByUser } from '@/lib/sms/customer-sms'

/**
 * Adds a storefront buyer to the shop owner's Customer SMS list.
 *
 * Runs once per new order, so the list keeps up without the owner pressing
 * "From orders". A number already on the list is left exactly as it is, which
 * keeps its name and its opt-out.
 *
 * Never throws: this sits inside paid-order settlement.
 */
export async function addBuyerToShopContacts(db: any, ownerId: string | null | undefined, buyerPhone: string | null | undefined): Promise<void> {
    try {
        const phone = normalizeGhanaPhone(String(buyerPhone || ''))
        if (!ownerId || !phone) return

        // The SHOP's account, never the owner's SMS Platform account.
        const account = await findSmsAccountByUser(db, ownerId, 'shop', 'id')
        if (!account) return

        const { error } = await db
            .from('sms_contacts')
            .upsert(
                { account_id: account.id, phone, source: 'order' },
                { onConflict: 'account_id,phone', ignoreDuplicates: true }
            )
        if (error) console.error('[ShopContacts] Could not save buyer:', error.message)
    } catch (err: any) {
        console.error('[ShopContacts] Unexpected error (order unaffected):', err?.message || err)
    }
}
