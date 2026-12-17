import { useId } from 'react'
import { cn } from '@/lib/utils'

/**
 * A plush Santa hat to perch on a logo or avatar: red velvet body flopping to
 * the right, with a fluffy fur brim and pompom. The fur edge is roughened with
 * an SVG turbulence filter, so it reads as fluff rather than a flat white band.
 *
 * The caller positions it: put the logo in a `relative` box and give the hat
 * something like `absolute -top-4 -right-4 w-10 rotate-[18deg]`. It never takes
 * clicks.
 */
export function SantaHat({ className }: { className?: string }) {
    const id = useId().replace(/:/g, '')
    return (
        <svg
            aria-hidden="true"
            viewBox="0 0 100 90"
            className={cn('pointer-events-none select-none overflow-visible drop-shadow-[0_3px_4px_rgba(0,0,0,0.28)]', className)}
        >
            <defs>
                {/* Velvet: lit from the top left, deep crimson in the shadows */}
                <radialGradient id={`velvet-${id}`} cx="0.35" cy="0.2" r="0.95">
                    <stop offset="0" stopColor="#ff4d5e" />
                    <stop offset="0.45" stopColor="#dc1f30" />
                    <stop offset="0.85" stopColor="#a10f1f" />
                    <stop offset="1" stopColor="#7a0a16" />
                </radialGradient>
                <radialGradient id={`fur-${id}`} cx="0.4" cy="0.3" r="0.85">
                    <stop offset="0" stopColor="#ffffff" />
                    <stop offset="0.6" stopColor="#f4f4f5" />
                    <stop offset="1" stopColor="#cfd4dc" />
                </radialGradient>
                {/* Fluff: displace the fur outline with fine noise */}
                <filter id={`fluff-${id}`} x="-20%" y="-30%" width="140%" height="160%">
                    <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="3" result="noise" />
                    <feDisplacementMap in="SourceGraphic" in2="noise" scale="4.5" xChannelSelector="R" yChannelSelector="G" />
                </filter>
                {/* Soft velvet sheen */}
                <filter id={`soft-${id}`} x="-20%" y="-20%" width="140%" height="140%">
                    <feGaussianBlur stdDeviation="2.2" />
                </filter>
            </defs>

            {/* Body */}
            <path
                d="M10 64 C 12 36 30 13 55 11 C 73 10 87 22 89 44 C 90 50 89 55 86 59 C 82 47 74 39 64 39 C 56 39 52 49 52 64 Z"
                fill={`url(#velvet-${id})`}
            />
            {/* Fold where the tip flops over, and the shadowed underside */}
            <path d="M64 39 C 74 39 82 47 86 59 C 80 51 72 46 63 45 Z" fill="#5c0712" opacity="0.55" />
            <path d="M30 30 C 38 22 48 18 58 18" stroke="#7a0a16" strokeWidth="2.2" fill="none" opacity="0.35" strokeLinecap="round" />
            <path d="M22 50 C 26 40 33 33 42 29" stroke="#7a0a16" strokeWidth="1.8" fill="none" opacity="0.3" strokeLinecap="round" />
            {/* Sheen */}
            <ellipse cx="36" cy="28" rx="13" ry="6" fill="#ffffff" opacity="0.28" transform="rotate(-28 36 28)" filter={`url(#soft-${id})`} />

            {/* Fur brim */}
            <g filter={`url(#fluff-${id})`}>
                <path
                    d="M3 66 C 3 57 15 54 32 54 C 50 54 61 57 61 66 C 61 75 50 79 32 79 C 15 79 3 75 3 66 Z"
                    fill={`url(#fur-${id})`}
                />
                {/* Pompom */}
                <circle cx="86" cy="63" r="11.5" fill={`url(#fur-${id})`} />
            </g>
            {/* Fur shading, kept outside the filter so it stays soft */}
            <path d="M8 70 C 18 76 46 77 57 70" stroke="#c7ccd4" strokeWidth="2.5" fill="none" opacity="0.6" strokeLinecap="round" filter={`url(#soft-${id})`} />
            <circle cx="83" cy="59" r="4" fill="#ffffff" opacity="0.9" filter={`url(#soft-${id})`} />
        </svg>
    )
}
