import { useSyncExternalStore } from 'react'

/**
 * Where the user has just tapped to go, until that page arrives.
 *
 * Lets the dashboard answer a tap on the phone itself (highlight the tab, show the
 * new page's outline) instead of waiting for the server. Costs no request.
 *
 * Only call beginNav when a navigation really starts. Some pages cancel link taps
 * (unsaved shop changes, a swipe on the carousel), and announcing those would hide
 * the page the user is still on.
 */

// A navigation that has gone nowhere by now has failed; give the old page back.
const GIVE_UP_MS = 8_000

let pending: string | null = null
let timer: ReturnType<typeof setTimeout> | undefined
const listeners = new Set<() => void>()

function set(next: string | null) {
    if (timer) clearTimeout(timer)
    timer = next ? setTimeout(() => set(null), GIVE_UP_MS) : undefined
    if (next === pending) return
    pending = next
    listeners.forEach(l => l())
}

/** Announce a navigation. Ignores other sites and links to the page already open. */
export function beginNav(href: string) {
    const url = new URL(href, window.location.href)
    if (url.origin !== window.location.origin || url.pathname === window.location.pathname) return
    set(url.pathname)
}

export function endNav() {
    set(null)
}

function subscribe(listener: () => void) {
    listeners.add(listener)
    return () => { listeners.delete(listener) }
}

/** The path being opened, or null. */
export function useNavPending() {
    return useSyncExternalStore(subscribe, () => pending, () => null)
}
