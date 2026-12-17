'use client'

import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import { useNavPending } from '@/lib/nav-pending'
import DashboardLoading from '@/app/dashboard/loading'

// A page already on the phone opens faster than this, and flashing grey boxes in
// front of it would make it feel slower. Still inside the ~100ms that reads as instant.
const SHOW_AFTER_MS = 70

/**
 * Swaps the page for its outline as soon as another dashboard page is tapped,
 * rather than leaving the old one up until the server answers.
 *
 * The old page is hidden, not unmounted: if the navigation fails it comes back as
 * it was, typed-in form fields included.
 */
export function InstantOutline({ children }: { children: React.ReactNode }) {
    const pathname = usePathname()
    const pending = useNavPending()
    const [waitedFor, setWaitedFor] = useState<string | null>(null)

    const leaving = pending !== null && pending !== pathname && pending.startsWith('/dashboard')

    useEffect(() => {
        if (!leaving) {
            setWaitedFor(null)
            return
        }
        const t = setTimeout(() => {
            setWaitedFor(pending)
            window.scrollTo(0, 0)
        }, SHOW_AFTER_MS)
        return () => clearTimeout(t)
    }, [leaving, pending])

    const show = leaving && waitedFor === pending
    return (
        <>
            {show && <DashboardLoading />}
            <div hidden={show}>{children}</div>
        </>
    )
}
