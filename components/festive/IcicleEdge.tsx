import { useId } from 'react'
import { cn } from '@/lib/utils'

/**
 * A strip of snow with icicles hanging from it. Tiles a 72px pattern so the
 * icicles keep their shape at any width (a stretched viewBox would smear them).
 *
 * Position it yourself, e.g. `absolute inset-x-0 top-full` under a header or
 * `absolute inset-x-0 top-0` across the top of a card. `garland` adds the thin gold
 * line the header uses.
 */
export function IcicleEdge({
    className,
    garland = false,
    height = 18,
}: {
    className?: string
    garland?: boolean
    height?: number
}) {
    const id = useId().replace(/:/g, '')
    return (
        <svg
            aria-hidden="true"
            width="100%"
            height={height}
            className={cn('pointer-events-none select-none block', className)}
        >
            <defs>
                <linearGradient id={`ice-${id}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#ffffff" />
                    <stop offset="1" stopColor="#bfdbfe" />
                </linearGradient>
                {/* The light-blue outline is what makes white icicles readable on a
                    white header; on dark or coloured surfaces it reads as frost. */}
                <pattern id={`icicles-${id}`} width="72" height={height} patternUnits="userSpaceOnUse">
                    <g fill={`url(#ice-${id})`} stroke="#93c5fd" strokeWidth="0.9" strokeLinejoin="round">
                        {/* Icicles of uneven length */}
                        <path d="M2 3 L6 15 L10 3 Z" />
                        <path d="M13 3 L15.5 9 L18 3 Z" />
                        <path d="M22 3 L26.5 17 L31 3 Z" />
                        <path d="M35 3 L37.5 8 L40 3 Z" />
                        <path d="M44 3 L47.5 13 L51 3 Z" />
                        <path d="M55 3 L57 7 L59 3 Z" />
                        <path d="M62 3 L66 16 L70 3 Z" />
                    </g>
                    {/* Snow lip, drawn last so it covers the icicles' top edges */}
                    <rect x="0" y="0" width="72" height="4" fill="#ffffff" />
                    <rect x="0" y="3.6" width="72" height="0.8" fill="#bfdbfe" />
                </pattern>
            </defs>
            <rect width="100%" height={height} fill={`url(#icicles-${id})`} />
            {garland && <rect width="100%" height="1.5" y="0" fill="#d4a017" opacity="0.9" />}
        </svg>
    )
}
