'use client'

import { useEffect, useState } from 'react'
import { cn } from '@/lib/utils'

/** One arm of each crystal design, pointing up, with each stroke's width. */
const ARMS: Array<Array<[d: string, width: number]>> = [
    // Dendrite: two pairs of side branches
    [['M0 0V-10.5', 2.2], ['M-2.8-6.4 0-4.2 2.8-6.4', 1.7], ['M-2.2-9.4 0-7.8 2.2-9.4', 1.5]],
    // Star plate: a diamond at each tip
    [['M0 0V-10.5', 2.2], ['M0-11 1.6-8.6 0-6.2-1.6-8.6Z', 1.5]],
    // Fern: long feathery branches
    [['M0 0V-10.5', 2.2], ['M-3.4-6.6 0-3.5 3.4-6.6', 1.4], ['M-2.6-9 0-6.5 2.6-9', 1.4]],
]

/**
 * A crystal as a background image. Its outline is the same shape drawn wider
 * underneath, not a CSS drop-shadow: that did not show on iPhone, where white
 * flakes then vanished on white cards.
 */
function crystal(kind: number, edge: string) {
    const layer = (color: string, grow: number) => {
        const arm = ARMS[kind]
            .map(([d, w]) => `<path d="${d}" stroke-width="${(w + grow).toFixed(1)}"${d.endsWith('Z') ? ` fill="${color}"` : ''}/>`)
            .join('')
        const arms = [0, 60, 120, 180, 240, 300].map(a => `<g transform="rotate(${a})">${arm}</g>`).join('')
        return `<g stroke="${color}">${arms}<circle r="${2.6 + grow / 2}" fill="${color}" stroke="none"/></g>`
    }
    const svg =
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-13 -13 26 26" width="52" height="52" fill="none" stroke-linecap="round" stroke-linejoin="round">` +
        `${layer(edge, 2.2)}${layer('#fff', 0)}</svg>`
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`
}

const CRYSTAL_CSS = ARMS.map(
    (_, k) => `.xmas-k${k}{background-image:${crystal(k, '#5b7fc0')}}.dark .xmas-k${k}{background-image:${crystal(k, '#3b5170')}}`,
).join('')

/**
 * One flake's path: the full fall, two gentle sways and one turn. Plain numbers on
 * purpose. The same keyframes written with CSS variables had to be worked out
 * again for every flake on every frame, which cost a slow phone a third of its speed.
 */
function path(name: string, height: number, sway: number, turn: number) {
    const steps = 12
    const stops = Array.from({ length: steps + 1 }, (_, i) => {
        const t = i / steps
        const x = Math.sin(t * 4 * Math.PI) * sway
        return `${(t * 100).toFixed(2)}%{transform:translate3d(${x.toFixed(1)}px,${(height * t).toFixed(1)}px,0) rotate(${(turn * t).toFixed(1)}deg)}`
    })
    return `@keyframes ${name}{${stops.join('')}}`
}

/** Fewer flakes where they would cost the most: weak phones and data saver. */
function flakeCount() {
    const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } }
    if (nav.connection?.saveData || (nav.deviceMemory ?? 8) <= 2 || (nav.hardwareConcurrency ?? 8) <= 2) return 6
    return window.innerWidth < 640 ? 12 : 22
}

/**
 * Falling snow: crystal snowflakes that drift down over the whole page.
 *
 * Built to stay out of the way of scrolling and taps. Each flake is one empty
 * element with a background image and ONE animation (.xmas-flake in globals.css)
 * that falls, sways and turns together. It used to be three nested animations
 * around an inline SVG, which alone took a slow phone from 59 to 23 frames a
 * second. Keep it to one animation per flake, with no filters.
 *
 * Starts once the page has finished loading. Renders nothing for users who ask for
 * reduced motion: the global rule in globals.css would leave the flakes stuck.
 */
export function Snowfall({ className }: { className?: string }) {
    const [snow, setSnow] = useState<{ flakes: number; height: number } | null>(null)

    useEffect(() => {
        if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
        let timer: ReturnType<typeof setTimeout> | undefined
        const start = () => { timer = setTimeout(() => {
            // The screen's long side, so turning the phone never leaves flakes stopping short.
            const height = Math.max(window.innerHeight, window.innerWidth < 1024 ? Math.max(screen.width, screen.height) : 0)
            setSnow({ flakes: flakeCount(), height: height + 60 })
        }, 600) }
        if (document.readyState === 'complete') start()
        else window.addEventListener('load', start, { once: true })
        return () => {
            window.removeEventListener('load', start)
            if (timer) clearTimeout(timer)
        }
    }, [])

    if (!snow) return null

    const flakes = Array.from({ length: snow.flakes }, (_, i) => {
        // Deterministic scatter, stable between renders. A sine hash: a
        // linear one (i * a mod m) put neighbouring flakes on a diagonal line.
        const r = (n: number) => {
            const x = Math.sin((i + 1) * 12.9898 + n * 78.233) * 43758.5453
            return x - Math.floor(x)
        }
        const depth = r(1) // 0 = far, 1 = near
        const size = Math.round(14 + depth * 13) // 14–27px
        const fallSecs = 16 - depth * 7 + r(2) * 3 // near flakes fall faster
        return {
            className: `xmas-flake xmas-k${i % ARMS.length}`,
            keyframes: path(`xmas-f${i}`, snow.height, (10 + r(9) * 20) * (r(7) > 0.5 ? 1 : -1), r(8) > 0.5 ? 360 : -360),
            style: {
                // Even columns with a random nudge: a few flakes still cover the width.
                left: `${(((i + r(5)) / snow.flakes) * 100).toFixed(1)}%`,
                width: size,
                height: size,
                opacity: (0.85 + depth * 0.15).toFixed(2),
                animationName: `xmas-f${i}`,
                animationDuration: `${fallSecs.toFixed(1)}s`,
                // Negative delay: the page opens mid-snowfall rather than with
                // every flake starting at the top together.
                animationDelay: `-${(r(6) * fallSecs).toFixed(1)}s`,
            } as React.CSSProperties,
        }
    })

    return (
        <div
            aria-hidden="true"
            className={cn('pointer-events-none fixed inset-0 z-[35] overflow-hidden', className)}
            style={{ contain: 'strict' }}
        >
            <style dangerouslySetInnerHTML={{ __html: CRYSTAL_CSS + flakes.map(f => f.keyframes).join('') }} />
            {flakes.map(f => <span key={f.style.animationName} className={f.className} style={f.style} />)}
        </div>
    )
}
