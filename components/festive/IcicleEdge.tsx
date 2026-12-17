import { useId } from 'react'
import { cn } from '@/lib/utils'

// One 260px tile of icicles: [x, width, length]. Spaced and sized unevenly so the
// edge looks like real ice rather than a saw blade. The tile repeats across any
// width without stretching the shapes.
const TILE = 260
const ICICLES: Array<[number, number, number]> = [
    [8, 6, 22],
    [36, 4, 10],
    [62, 7, 27],
    [101, 4, 13],
    [128, 8, 20],
    [166, 3, 8],
    [188, 6, 25],
    [226, 5, 15],
]
// Drops falling from the longest icicles: [x, y].
const DROPS: Array<[number, number]> = [
    [65.5, 31],
    [191, 29],
]

/** A tapering icicle with a rounded tip, hanging from y=0. */
function iciclePath(x: number, w: number, len: number) {
    const mid = x + w / 2
    return `M${x} 0 L${x + w} 0 C${x + w * 0.85} ${len * 0.55} ${mid + 0.9} ${len - 1.2} ${mid} ${len} C${mid - 0.9} ${len - 1.2} ${x + w * 0.15} ${len * 0.55} ${x} 0 Z`
}

/**
 * Glassy icicles hanging from a thin gold garland, like the strip under a
 * header. Position it yourself, e.g. `absolute inset-x-0 top-full` under a
 * header or `absolute inset-x-0 top-0` across the top of a card. `garland` adds
 * the gold line.
 */
export function IcicleEdge({
    className,
    garland = false,
    height = 34,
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
                {/* Frosted at the root, clear toward the tip */}
                <linearGradient id={`ice-${id}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#ffffff" stopOpacity="0.98" />
                    <stop offset="0.45" stopColor="#e0f2fe" stopOpacity="0.85" />
                    <stop offset="1" stopColor="#7dd3fc" stopOpacity="0.35" />
                </linearGradient>
                <linearGradient id={`gold-${id}`} x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0" stopColor="#b8860b" />
                    <stop offset="0.5" stopColor="#f5d77a" />
                    <stop offset="1" stopColor="#b8860b" />
                </linearGradient>
                <pattern id={`icicles-${id}`} width={TILE} height={height} patternUnits="userSpaceOnUse">
                    {ICICLES.map(([x, w, len]) => (
                        <g key={x}>
                            <path
                                d={iciclePath(x, w, len)}
                                fill={`url(#ice-${id})`}
                                stroke="#93c5fd"
                                strokeOpacity="0.55"
                                strokeWidth="0.6"
                            />
                            {/* Light catching the left face */}
                            <path
                                d={`M${x + w * 0.3} 1.5 L${x + w * 0.42} ${len * 0.6}`}
                                stroke="#ffffff"
                                strokeOpacity="0.9"
                                strokeWidth="0.8"
                                strokeLinecap="round"
                            />
                        </g>
                    ))}
                    {DROPS.map(([x, y]) => (
                        <ellipse key={x} cx={x} cy={y} rx="1.3" ry="1.7" fill="#60a5fa" opacity="0.7" />
                    ))}
                    {/* Snow lying along the garland */}
                    <rect x="0" y="0" width={TILE} height="2.5" rx="1.25" fill="#ffffff" />
                </pattern>
            </defs>
            <rect width="100%" height={height} fill={`url(#icicles-${id})`} />
            {garland && <rect width="100%" height="2" y="0" fill={`url(#gold-${id})`} />}
        </svg>
    )
}
