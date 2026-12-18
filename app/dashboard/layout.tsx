import { DashboardShell } from '@/components/dashboard/dashboard-shell'
import { Snowfall } from '@/components/festive/Snowfall'
import { getPublicConfig } from '@/lib/public-config'

/**
 * Reads the Christmas switch on the server (from the cached site settings, so no
 * database call) and puts the snow in the page itself. It sits outside the shell so
 * it falls from the first paint, not once the login check is done.
 */
export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
    const { christmasThemeEnabled } = await getPublicConfig()
    return (
        <>
            {christmasThemeEnabled && <Snowfall />}
            <DashboardShell festive={christmasThemeEnabled}>{children}</DashboardShell>
        </>
    )
}
