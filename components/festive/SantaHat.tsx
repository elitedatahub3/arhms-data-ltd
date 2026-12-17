import { useId } from 'react'
import { cn } from '@/lib/utils'

/**
 * A plush Santa hat to perch on a logo or avatar: a tall red velvet cone that
 * bends over to the right, its pompom hanging beside a thick fur brim.
 *
 * Texture comes from SVG filters rather than an image, so it stays sharp at any
 * size and costs no download:
 * - fur: the outline is roughened with turbulence, then lit with the same noise
 *   as a bump map, so the white reads as fluffy fibres with depth;
 * - velvet: a fine, low-contrast lit grain multiplied over the red.
 *
 * The caller positions it: put the logo in a `relative` box and give the hat
 * something like `absolute -top-5 -right-5 w-11 rotate-[14deg]`. It never takes
 * clicks.
 */
export function SantaHat({ className }: { className?: string }) {
    const id = useId().replace(/:/g, '')
    const u = (name: string) => `url(#${name}-${id})`
    return (
        <svg
            aria-hidden="true"
            viewBox="0 0 120 112"
            className={cn('pointer-events-none select-none overflow-visible drop-shadow-[0_4px_5px_rgba(0,0,0,0.3)]', className)}
        >
            <defs>
                {/* Velvet body: lit from the upper left, crimson in shadow */}
                <linearGradient id={`velvet-${id}`} x1="0.1" y1="0.1" x2="0.9" y2="0.8">
                    <stop offset="0" stopColor="#ff5a64" />
                    <stop offset="0.35" stopColor="#e3202f" />
                    <stop offset="0.75" stopColor="#b3101f" />
                    <stop offset="1" stopColor="#7d0814" />
                </linearGradient>
                {/* The flopped-over flap is in its own shadow */}
                <linearGradient id={`flap-${id}`} x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0" stopColor="#c81627" />
                    <stop offset="1" stopColor="#6e0612" />
                </linearGradient>
                <radialGradient id={`fur-${id}`} cx="0.38" cy="0.28" r="0.9">
                    <stop offset="0" stopColor="#ffffff" />
                    <stop offset="0.55" stopColor="#f6f6f7" />
                    <stop offset="0.85" stopColor="#dcdfe4" />
                    <stop offset="1" stopColor="#b9bec7" />
                </radialGradient>

                <filter id={`fur-fx-${id}`} x="-25%" y="-35%" width="150%" height="170%">
                    <feTurbulence type="fractalNoise" baseFrequency="0.5" numOctaves="3" seed="7" result="noise" />
                    <feDisplacementMap in="SourceGraphic" in2="noise" scale="6" xChannelSelector="R" yChannelSelector="G" result="fluff" />
                    <feDiffuseLighting in="noise" lightingColor="#ffffff" surfaceScale="1" result="bump">
                        <feDistantLight azimuth="225" elevation="70" />
                    </feDiffuseLighting>
                    <feComposite in="bump" in2="fluff" operator="in" result="litFur" />
                    <feBlend in="litFur" in2="fluff" mode="multiply" result="textured" />
                    {/* Keep the texture gentle: mostly clean white, a little tuft shading */}
                    <feComposite in="textured" in2="fluff" operator="arithmetic" k2="0.4" k3="0.6" />
                </filter>

                <filter id={`velvet-fx-${id}`} x="0" y="0" width="100%" height="100%">
                    <feTurbulence type="fractalNoise" baseFrequency="1.6" numOctaves="2" seed="2" result="grain" />
                    <feDiffuseLighting in="grain" lightingColor="#ffffff" surfaceScale="0.7" result="lit">
                        <feDistantLight azimuth="225" elevation="65" />
                    </feDiffuseLighting>
                    <feComposite in="lit" in2="SourceGraphic" operator="in" result="litGrain" />
                    <feBlend in="litGrain" in2="SourceGraphic" mode="multiply" />
                </filter>

                <filter id={`soft-${id}`} x="-30%" y="-30%" width="160%" height="160%">
                    <feGaussianBlur stdDeviation="2.4" />
                </filter>
            </defs>

            {/* ── Velvet body ─────────────────────────────────── */}
            <g filter={u('velvet-fx')}>
                {/* Back of the hat, seen in the gap under the hanging tip. Drawn
                    first and overlapping both, so no seam shows between them. */}
                <path d="M74 18 C 86 22 93 34 94 52 L 95 88 L 70 88 C 68 58 70 36 74 18 Z" fill="#7a0815" />
                {/* Cone rising from the brim to a crest */}
                <path
                    d="M13 86 C 15 58 28 31 54 14 C 63 8 72 6 79 8 L 83 22 C 77 36 73 58 75 86 Z"
                    fill={u('velvet')}
                />
                {/* The tip, flopped over and hanging down the right side */}
                <path
                    d="M73 8 C 90 4 104 17 106 38 C 107 51 106 63 104 76 L 92 76 C 93 62 93 49 90 39 C 88 30 84 24 79 21 Z"
                    fill={u('flap')}
                />
            </g>
            {/* Shadow under the fold, down the cone's right side */}
            <path d="M82 22 C 76 37 73 58 75 84" stroke="#3d030a" strokeWidth="3.4" fill="none" opacity="0.55" strokeLinecap="round" filter={u('soft')} />
            {/* Inner edge of the hanging tip */}
            <path d="M80 22 C 87 28 92 40 92.5 60" stroke="#3d030a" strokeWidth="2.4" fill="none" opacity="0.5" strokeLinecap="round" filter={u('soft')} />
            {/* Light along the top of the fold */}
            <path d="M76 7 C 92 5 103 18 105 38" stroke="#ff7480" strokeWidth="2.6" fill="none" opacity="0.6" strokeLinecap="round" filter={u('soft')} />
            {/* Wrinkles in the cone */}
            <path d="M28 70 C 30 52 36 38 46 28" stroke="#7d0814" strokeWidth="3" fill="none" opacity="0.4" strokeLinecap="round" filter={u('soft')} />
            <path d="M52 72 C 52 58 55 46 60 36" stroke="#7d0814" strokeWidth="2.6" fill="none" opacity="0.35" strokeLinecap="round" filter={u('soft')} />
            {/* Sheen across the crown */}
            <ellipse cx="40" cy="34" rx="15" ry="6" fill="#ffffff" opacity="0.3" transform="rotate(-42 40 34)" filter={u('soft')} />
            <ellipse cx="70" cy="16" rx="9" ry="3.5" fill="#ffffff" opacity="0.22" transform="rotate(-12 70 16)" filter={u('soft')} />

            {/* ── Fur ─────────────────────────────────────────── */}
            {/* Shadow the brim casts on the velvet */}
            <path d="M14 80 C 30 74 58 74 76 80" stroke="#4d040d" strokeWidth="5" fill="none" opacity="0.45" filter={u('soft')} />
            <g filter={u('fur-fx')}>
                {/* Thick brim */}
                <path
                    d="M3 88 C 2 76 18 71 42 71 C 66 71 82 75 82 87 C 82 99 66 104 42 104 C 18 104 4 100 3 88 Z"
                    fill={u('fur')}
                />
                {/* Pompom, hanging beside the brim */}
                <circle cx="98.5" cy="84" r="13.5" fill={u('fur')} />
            </g>
            {/* Soft shading under the brim and pompom, outside the fur filter */}
            <path d="M10 96 C 26 103 60 103 76 95" stroke="#9aa1ad" strokeWidth="3" fill="none" opacity="0.45" strokeLinecap="round" filter={u('soft')} />
            <ellipse cx="94" cy="78" rx="5" ry="4" fill="#ffffff" opacity="0.85" filter={u('soft')} />
            <ellipse cx="26" cy="80" rx="12" ry="3.5" fill="#ffffff" opacity="0.8" filter={u('soft')} />
        </svg>
    )
}
