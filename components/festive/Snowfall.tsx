'use client'

import { useEffect, useState } from 'react'
import { cn } from '@/lib/utils'

/** A six-armed snow crystal, drawn in white with a soft blue edge. */
function Crystal() {
    return (
        <svg viewBox="0 0 24 24" className="xmas-crystal w-full h-full">
            <g stroke="#ffffff" strokeWidth="1.6" strokeLinecap="round" fill="none">
                {[0, 60, 120].map(a => (
                    <g key={a} transform={`rotate(${a} 12 12)`}>
                        <line x1="12" y1="2" x2="12" y2="22" />
                        <polyline points="9.5,4.5 12,7 14.5,4.5" />
                        <polyline points="9.5,19.5 12,17 14.5,19.5" />
                    </g>
                ))}
            </g>
            <circle cx="12" cy="12" r="1.8" fill="#ffffff" />
        </svg>
    )
}

/**
 * Falling snow. Pure CSS animation (see .xmas-* in globals.css): no canvas and no
 * per-frame JS, so it costs one composited transform per flake.
 *
 * Three depths: small, faint, slightly blurred flakes far away; bright glowing
 * orbs in the middle; and a few crystals up close that turn as they fall.
 *
 * Renders nothing on the server and nothing for users who ask for reduced motion.
 * The global reduced-motion rule in globals.css would only shorten the animation,
 * leaving flakes stuck at the top of the screen, so this checks the preference
 * itself.
 *
 * `scoped` fills its nearest positioned parent (a storefront hero) instead of the
 * viewport; `fall` is then the distance a flake drops, in px.
 */
export function Snowfall({
    scoped = false,
    count,
    fall,
    className,
}: {
    scoped?: boolean
    count?: number
    fall?: number
    className?: string
}) {
    const [flakes, setFlakes] = useState<number | null>(null)

    useEffect(() => {
        if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
        const small = window.innerWidth < 640
        setFlakes(count ?? (scoped ? (small ? 16 : 24) : (small ? 22 : 36)))
    }, [count, scoped])

    if (!flakes) return null

    return (
        <div
            aria-hidden="true"
            className={cn(
                'pointer-events-none overflow-hidden',
                scoped ? 'absolute inset-0 z-[5]' : 'fixed inset-0 z-[35]',
                className,
            )}
            style={fall ? ({ ['--xmas-fall' as string]: `${fall}px` } as React.CSSProperties) : undefined}
        >
            {Array.from({ length: flakes }, (_, i) => {
                // Deterministic scatter, stable between renders. A sine hash: a
                // linear one (i * a mod m) put neighbouring flakes on a diagonal line.
                const r = (n: number) => {
                    const x = Math.sin((i + 1) * 12.9898 + n * 78.233) * 43758.5453
                    return x - Math.floor(x)
                }
                const depth = r(7)
                const crystal = i % 6 === 0
                const far = !crystal && depth < 0.35
                const size = crystal ? 12 + Math.round(r(1) * 6) : far ? 3 + Math.round(r(1) * 3) : 6 + Math.round(r(1) * 6)
                // Near flakes fall faster, far ones drift slowly.
                const duration = crystal ? 10 + r(2) * 6 : far ? 16 + r(2) * 8 : 10 + r(2) * 7
                return (
                    <span
                        key={i}
                        className={cn('xmas-flake', crystal ? 'xmas-flake-crystal' : far ? 'xmas-flake-far' : 'xmas-flake-orb')}
                        style={{
                            left: `${(r(3) * 100).toFixed(2)}%`,
                            width: size,
                            height: size,
                            opacity: far ? 0.45 + r(4) * 0.2 : 0.75 + r(4) * 0.25,
                            animationDuration: `${duration.toFixed(1)}s`,
                            // Negative delay: the page opens mid-snowfall rather
                            // than with every flake starting at the top together.
                            animationDelay: `-${(r(5) * duration).toFixed(1)}s`,
                            ['--xmas-drift' as string]: `${Math.round((r(6) - 0.5) * 70)}px`,
                        } as React.CSSProperties}
                    >
                        {crystal && <Crystal />}
                    </span>
                )
            })}
        </div>
    )
}
