// One id per build: the commit on Vercel, else the time. next.config.ts and
// write-version.mjs both read it, in separate processes, so a time-based id is
// written to a file the first time and read back after that.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'

const file = new URL('../.next-build-id', import.meta.url)
const fromVercel = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 12)

function resolve() {
    if (fromVercel) return fromVercel
    if (existsSync(file)) return readFileSync(file, 'utf8').trim()
    const id = `local-${Date.now()}`
    writeFileSync(file, id)
    return id
}

export const buildId = resolve()
