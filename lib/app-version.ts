/**
 * Whether a newer version of the app than the one running is live. Set by
 * components/version-watch.tsx; read by the tap handling in
 * components/ui/nav-progress.tsx, which turns the next link tap into a full page
 * load so the new version opens with nothing lost.
 */
let updateReady = false

export function markUpdateReady() {
    updateReady = true
}

export function isUpdateReady() {
    return updateReady
}
