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
/**
 * How the hat is worn on a logo: the brim along the logo's top-right edge, the
 * pompom hanging outside it. In percentages of the logo's box, so the same fit
 * works on the 36px nav logo and the 88px hero logo alike. Use it on a hat
 * placed inside a `relative` box the size of the logo.
 */
export const HAT_ON_LOGO: React.CSSProperties = {
    position: 'absolute',
    width: '84%',
    top: '-18%',
    right: '-30%',
    transform: 'rotate(8deg)',
}

export function SantaHat({ className, style }: { className?: string; style?: React.CSSProperties }) {
    const id = useId().replace(/:/g, '')
    const u = (name: string) => `url(#${name}-${id})`
    return (
        <svg
            aria-hidden="true"
            viewBox="0 0 120 120"
            style={style}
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
                {/* Brim: bright on top, grey on its rolled underside, so it reads thick */}
                <linearGradient id={`brim-${id}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#ffffff" />
                    <stop offset="0.5" stopColor="#f4f5f7" />
                    <stop offset="0.8" stopColor="#d5d9df" />
                    <stop offset="1" stopColor="#a9afb9" />
                </linearGradient>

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

            {/* The brim is drawn tilted (about 38°), as if seen sitting on the
                side of a head, while the cone stands upright and flops over to
                the right. Tilting the whole hat instead makes it look like it is
                lying on its side. */}

            {/* ── Velvet body ─────────────────────────────────── */}
            <g filter={u('velvet-fx')}>
                {/* Back of the hat, seen in the gap under the hanging tip. Drawn
                    first and overlapping both, so no seam shows between them. */}
                <path d="M78 20 C 90 26 96 40 96 58 L 96 100 L 76 98 C 84 74 88 46 78 20 Z" fill="#7a0815" />
                {/* Cone, rising from the tilted brim to a crest */}
                <path
                    d="M20 56 C 22 34 38 12 62 8 C 76 6 88 12 94 24 C 92 48 86 72 78 92 Z"
                    fill={u('velvet')}
                />
                {/* The tip, flopped over and hanging down the right side */}
                <path
                    d="M60 9 C 82 3 102 16 106 40 C 109 60 108 80 104 98 L 92 98 C 94 78 94 58 90 44 C 87 34 80 26 72 24 Z"
                    fill={u('flap')}
                />
            </g>
            {/* Shadow under the fold, down the cone's right side */}
            <path d="M90 26 C 88 50 84 72 80 90" stroke="#3d030a" strokeWidth="3.4" fill="none" opacity="0.55" strokeLinecap="round" filter={u('soft')} />
            {/* Inner edge of the hanging tip */}
            <path d="M78 24 C 86 30 91 44 92 64" stroke="#3d030a" strokeWidth="2.4" fill="none" opacity="0.5" strokeLinecap="round" filter={u('soft')} />
            {/* Light along the top of the fold */}
            <path d="M62 8 C 84 3 101 16 105 38" stroke="#ff7480" strokeWidth="2.6" fill="none" opacity="0.6" strokeLinecap="round" filter={u('soft')} />
            {/* Wrinkles in the cone */}
            <path d="M30 56 C 32 42 40 28 52 18" stroke="#7d0814" strokeWidth="3" fill="none" opacity="0.4" strokeLinecap="round" filter={u('soft')} />
            <path d="M56 76 C 56 60 60 46 66 34" stroke="#7d0814" strokeWidth="2.6" fill="none" opacity="0.35" strokeLinecap="round" filter={u('soft')} />
            {/* Sheen across the crown */}
            <ellipse cx="42" cy="30" rx="14" ry="5.5" fill="#ffffff" opacity="0.3" transform="rotate(-50 42 30)" filter={u('soft')} />
            <ellipse cx="66" cy="14" rx="8" ry="3" fill="#ffffff" opacity="0.22" transform="rotate(-10 66 14)" filter={u('soft')} />

            {/* ── Fur ─────────────────────────────────────────── */}
            {/* Shadow the brim casts on the velvet */}
            <path d="M26 44 C 42 58 62 72 80 84" stroke="#4d040d" strokeWidth="5" fill="none" opacity="0.45" filter={u('soft')} />
            <g filter={u('fur-fx')}>
                {/* Thick brim, tilted */}
                <ellipse cx="46" cy="74" rx="34" ry="14.5" transform="rotate(38 46 74)" fill={u('brim')} />
                {/* Pompom, hanging below the end of the brim */}
                <circle cx="98" cy="104" r="14" fill={u('fur')} />
            </g>
            {/* Soft shading under the brim, highlights on brim and pompom */}
            <path d="M14 66 C 28 82 46 96 64 104" stroke="#9aa1ad" strokeWidth="3" fill="none" opacity="0.45" strokeLinecap="round" filter={u('soft')} />
            <ellipse cx="36" cy="58" rx="12" ry="3.5" fill="#ffffff" opacity="0.8" transform="rotate(38 36 58)" filter={u('soft')} />
            <ellipse cx="93" cy="98" rx="5" ry="4" fill="#ffffff" opacity="0.85" filter={u('soft')} />
        </svg>
    )
}
