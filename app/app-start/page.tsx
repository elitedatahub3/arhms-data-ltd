import type { Metadata } from 'next'
import { unstable_cache } from 'next/cache'
import { createServerClient } from '@/lib/supabase'
import { getPublicConfig } from '@/lib/public-config'
import { resolveGuestStoreUrl } from '@/lib/guest-store-url'
import { AppStartFlow } from '@/components/app-start/AppStartFlow'

/**
 * Where the installed ARHMS app (Play Store TWA and installed PWA) opens.
 * Signed-in users never see this page: the middleware sends them to /dashboard.
 * Everyone else gets the first-run screens once, then the welcome screen.
 */
export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
    title: 'ARHMS',
    robots: { index: false, follow: false },
}

// Delivered data orders, for the welcome screen. One count every 6 hours;
// null (stat hidden) if the query fails.
const getDeliveredOrderCount = unstable_cache(
    async (): Promise<number | null> => {
        const supabaseAdmin = createServerClient()
        const { count, error } = await (supabaseAdmin
            .from('orders')
            .select('id', { count: 'exact', head: true })
            .eq('status', 'completed') as any)
        if (error) throw error
        return typeof count === 'number' ? count : null
    },
    ['app-start-delivered-orders-v1'],
    { revalidate: 6 * 60 * 60 }
)

export default async function AppStartPage() {
    const config = await getPublicConfig()
    const [guestUrl, delivered] = await Promise.all([
        resolveGuestStoreUrl(config.guestStorefrontUrl),
        getDeliveredOrderCount().catch(() => null),
    ])

    return <AppStartFlow guestUrl={guestUrl} deliveredOrders={delivered} />
}
