import { cn } from '@/lib/utils'
import { HAT_CSS } from './SantaHat'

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

/** Side-to-side position at each of 12 steps down: two gentle sways per fall. */
const SWAY = [0, 0.87, 0.87, 0, -0.87, -0.87, 0, 0.87, 0.87, 0, -0.87, -0.87, 0]

/**
 * The paths flakes share: fall, two sways and one full turn. Plain lengths on
 * purpose. The same keyframes written with CSS variables had to be worked out
 * again for every flake on every frame, which cost a slow phone a third of its speed.
 */
const PATHS: Array<[sway: number, turn: number]> = [[14, 360], [-20, -360], [28, 360], [-12, -360]]

const PATH_CSS = PATHS.map(([sway, turn], k) => {
    const last = SWAY.length - 1
    const stops = SWAY.map((x, i) => {
        const t = i / last
        return `${(t * 100).toFixed(1)}%{transform:translate3d(${(x * sway).toFixed(1)}px,calc(${(t * 100).toFixed(1)}vh + ${(t * 60).toFixed(0)}px),0) rotate(${turn * t}deg)}`
    })
    return `@keyframes xmas-f${k}{${stops.join('')}}`
}).join('')

// Phones get the first 12. (The <style> is the first child, hence 14.)
const DESKTOP_FLAKES = 22
const LAYOUT_CSS =
    '@media (max-width:639px){.xmas-snow>:nth-child(n+14){display:none}}' +
    '@media (prefers-reduced-motion:reduce){.xmas-snow{display:none}}'

/**
 * Scatter, 0 to 1. Whole-number maths only: the server and the phone must get the
 * same answer, and Math.sin is allowed to differ between browsers.
 */
function scatter(i: number, n: number) {
    let h = Math.imul(i + 1, 374761393) ^ Math.imul(n + 1, 668265263)
    h = Math.imul(h ^ (h >>> 13), 1274126177)
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

const FLAKES = Array.from({ length: DESKTOP_FLAKES }, (_, i) => {
    const depth = scatter(i, 1) // 0 = far, 1 = near
    const size = Math.round(14 + depth * 13) // 14–27px
    const fallSecs = 16 - depth * 7 + scatter(i, 2) * 3 // near flakes fall faster
    return {
        className: `xmas-flake xmas-k${i % ARMS.length}`,
        style: {
            // Golden-ratio steps: any first few flakes are already spread across the width.
            left: `${(((i * 0.618034 + 0.07) % 1) * 98).toFixed(1)}%`,
            width: size,
            height: size,
            opacity: (0.85 + depth * 0.15).toFixed(2),
            animationName: `xmas-f${i % PATHS.length}`,
            animationDuration: `${fallSecs.toFixed(1)}s`,
            // Negative delay: the page opens mid-snowfall rather than with every
            // flake starting at the top together.
            animationDelay: `-${(scatter(i, 6) * fallSecs).toFixed(1)}s`,
        } as React.CSSProperties,
    }
})

/**
 * Falling snow: crystal snowflakes that drift down over the whole page.
 *
 * Plain HTML and CSS with no hooks, so the server sends it in the page and it is
 * already falling at first paint. Keep it that way: starting it from an effect made
 * it wait for the page's code to download, and on weak mobile data that looked like
 * no snow at all.
 *
 * Also built to stay out of the way of scrolling and taps: each flake is one empty
 * element with a background image and ONE animation that falls, sways and turns
 * together, and no filters. Three nested animations around an inline SVG took a slow
 * phone from 59 to 23 frames a second.
 *
 * Hidden for users who ask for reduced motion. Also carries the Santa hat's
 * picture (HAT_CSS), which stays available then: hiding the box does not turn off
 * its <style>.
 */
export function Snowfall({ className }: { className?: string }) {
    return (
        <div
            aria-hidden="true"
            className={cn('xmas-snow pointer-events-none fixed inset-0 z-[35] overflow-hidden', className)}
            style={{ contain: 'strict' }}
        >
            <style dangerouslySetInnerHTML={{ __html: CRYSTAL_CSS + PATH_CSS + LAYOUT_CSS + HAT_CSS }} />
            {FLAKES.map((f, i) => <span key={i} className={f.className} style={f.style} />)}
        </div>
    )
}
