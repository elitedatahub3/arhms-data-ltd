import { unstable_cache } from 'next/cache'
import { createServerClient } from '@/lib/supabase'

const GUEST_STORE_REVALIDATE_SECONDS = 600

// The oldest approved, active, priced shop — the fallback "Buy as Guest" target.
// Null when there is none; throws on a real query error so it isn't cached.
const getCachedFallbackShopSlug = unstable_cache(
    async (): Promise<string | null> => {
        const supabaseAdmin = createServerClient()
        const { data: shop, error } = await (supabaseAdmin
            .from('shop_profiles')
            .select('shop_slug')
            .eq('approval_status', 'approved')
            .eq('is_active', true)
            .eq('pricing_status', 'approved')
            .order('created_at', { ascending: true })
            .limit(1)
            .maybeSingle() as any)
        if (error) throw error
        return shop?.shop_slug ?? null
    },
    ['landing-fallback-shop-slug-v1'],
    { revalidate: GUEST_STORE_REVALIDATE_SECONDS }
)

/**
 * The "Buy as Guest" store URL:
 * 1. the admin-configured URL, if it's set and not the placeholder
 * 2. otherwise the first approved, active shop in the database
 * 3. otherwise '' (callers hide the button)
 */
export async function resolveGuestStoreUrl(configuredUrl: string | null | undefined): Promise<string> {
    const isPlaceholder = !configuredUrl || configuredUrl.endsWith('/shop/demo')
    if (!isPlaceholder) return configuredUrl as string

    try {
        const shopSlug = await getCachedFallbackShopSlug()
        if (!shopSlug) return ''
        const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://arhmsgh.com'
        return `${baseUrl}/shop/${shopSlug}`
    } catch {
        return ''
    }
}
