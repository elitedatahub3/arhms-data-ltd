import { getPublicConfig } from '@/lib/public-config'
import { resolveGuestStoreUrl } from '@/lib/guest-store-url'
import nextDynamic from 'next/dynamic'
import { Snowfall } from '@/components/festive/Snowfall'

// Lazy-load the 44KB LandingClientShell so it's split into a separate
// JS chunk — prevents tab crashes on low-end phones with 512MB RAM
const LandingClientShell = nextDynamic(
    () => import('@/components/landing/LandingClientShell').then(m => ({ default: m.LandingClientShell })),
    { loading: () => null }
)

// Alternate homepage that advertises only the Results Checker product.
// Rendered when the `landing_rc_only_enabled` admin toggle is ON.
const ResultCheckerLanding = nextDynamic(
    () => import('@/components/landing/ResultCheckerLanding').then(m => ({ default: m.ResultCheckerLanding })),
    { loading: () => null }
)

// Refresh every 10 minutes so a new approved shop is picked up quickly.
// NOTE: the root layout opts every route out of static rendering, so this export
// on its own never cached anything — each landing view re-ran the queries below.
// The data is cached explicitly with unstable_cache instead.
// force-dynamic makes that explicit for the build too: prerendering "/" kept
// running past Next's 60s per-page limit and failed whole deploys, for a page
// that is rendered per request anyway.
export const dynamic = 'force-dynamic'

export default async function HomePage() {
    // Fetch public config server-side — serializable data only passed to client
    const config = await getPublicConfig()

    // When the admin toggle is ON, the homepage advertises only the Results
    // Checker product. No guest-store resolution is needed — the CTA links
    // straight to /dashboard/results-checker.
    if (config.landingRcOnlyEnabled) {
        return (
            <>
                {config.christmasThemeEnabled && <Snowfall />}
                <ResultCheckerLanding
                    initialAdminPhone={config.whatsappAdminNumber}
                    initialWhatsappGroupLink={config.whatsappGroupLink}
                    initialWhatsappChannelLink={config.whatsappChannelLink}
                />
            </>
        )
    }

    // Admin-configured guest store, else the first approved shop, else hidden.
    const guestUrl = await resolveGuestStoreUrl(config.guestStorefrontUrl)

    return (
        <LandingClientShell
            initialGuestUrl={guestUrl}
            initialAdminPhone={config.whatsappAdminNumber}
            initialPlanPrices={config.upgradePrices}
            initialWhatsappGroupLink={config.whatsappGroupLink}
            initialWhatsappChannelLink={config.whatsappChannelLink}
            festive={config.christmasThemeEnabled}
        />
    )
}
