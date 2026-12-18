import { AdminShell } from '@/components/admin/admin-shell'
import { Snowfall } from '@/components/festive/Snowfall'
import { getPublicConfig } from '@/lib/public-config'

/**
 * Reads the Christmas switch on the server, as app/dashboard/layout.tsx does: the
 * admin panel shares the dashboard's header and sidebar, whose hats and icicles
 * follow this switch, and the snow is in the page from the first paint.
 */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
    const { christmasThemeEnabled } = await getPublicConfig()
    return (
        <>
            {christmasThemeEnabled && <Snowfall />}
            <AdminShell festive={christmasThemeEnabled}>{children}</AdminShell>
        </>
    )
}
