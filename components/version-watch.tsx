'use client'

import { useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { isUpdateReady, markUpdateReady } from '@/lib/app-version'

const RUNNING = process.env.NEXT_PUBLIC_BUILD_ID ?? 'dev'
// Asked when the app comes back to the screen, and now and then while it stays
// open. /version.json is a static file from Vercel's CDN: no function runs.
const MIN_GAP_MS = 5 * 60 * 1000
const WHILE_OPEN_MS = 15 * 60 * 1000
// Time to let a tap carry the user onto the new version before offering a button.
const OFFER_AFTER_MS = 60 * 1000

/**
 * Notices that a newer version of the app is live, so a phone that keeps the app
 * open (or resumes it from the background for days) does not stay on the old one.
 *
 * Never reloads by itself: that could cut off a form, a MoMo prompt or a payment
 * check. The next link tap becomes a full page load instead (see nav-progress.tsx),
 * and if none comes, a small Refresh bar appears.
 */
export function VersionWatch() {
    const [offer, setOffer] = useState(false)

    useEffect(() => {
        if (RUNNING === 'dev') return
        let last = 0
        let offerTimer: ReturnType<typeof setTimeout> | undefined

        const check = async () => {
            if (isUpdateReady() || document.visibilityState !== 'visible') return
            if (Date.now() - last < MIN_GAP_MS) return
            last = Date.now()
            try {
                const res = await fetch('/version.json', { cache: 'no-store' })
                if (!res.ok) return
                const { build } = await res.json()
                if (build && build !== RUNNING) {
                    markUpdateReady()
                    offerTimer = setTimeout(() => setOffer(true), OFFER_AFTER_MS)
                }
            } catch {
                // Offline or a blip: ask again next time.
            }
        }

        const first = setTimeout(check, 10_000)
        const every = setInterval(check, WHILE_OPEN_MS)
        document.addEventListener('visibilitychange', check)
        return () => {
            clearTimeout(first)
            clearInterval(every)
            if (offerTimer) clearTimeout(offerTimer)
            document.removeEventListener('visibilitychange', check)
        }
    }, [])

    if (!offer) return null

    return (
        <div className="fixed inset-x-0 top-[4.5rem] z-[60] flex justify-center px-4 pointer-events-none">
            <button
                type="button"
                onClick={() => window.location.reload()}
                className="pointer-events-auto flex items-center gap-2 rounded-full bg-slate-900 text-white dark:bg-white dark:text-slate-900 px-4 py-2 text-sm font-bold shadow-lg active:scale-95"
            >
                <RefreshCw className="h-4 w-4" />
                New version ready · Refresh
            </button>
        </div>
    )
}
