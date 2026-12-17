'use client'

import { useEffect, useState } from 'react'
import { cn } from '@/lib/utils'

/**
 * Falling snow. Pure CSS animation (see .xmas-flake in globals.css): no canvas and
 * no per-frame JS, so it costs one composited transform per flake.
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
        setFlakes(count ?? (scoped ? (small ? 14 : 22) : (small ? 18 : 32)))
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
                // Deterministic spread: a cheap hash of the index, so flakes do not
                // all line up and the pattern is stable between renders.
                const r = (n: number) => ((i * 9301 + n * 49297) % 233280) / 233280
                const size = 4 + Math.round(r(1) * 7)
                const duration = 9 + r(2) * 9
                return (
                    <span
                        key={i}
                        className="xmas-flake"
                        style={{
                            left: `${(r(3) * 100).toFixed(2)}%`,
                            width: size,
                            height: size,
                            opacity: 0.55 + r(4) * 0.4,
                            animationDuration: `${duration.toFixed(1)}s`,
                            // Negative delay: the page opens mid-snowfall rather
                            // than with every flake starting at the top together.
                            animationDelay: `-${(r(5) * duration).toFixed(1)}s`,
                            ['--xmas-drift' as string]: `${Math.round((r(6) - 0.5) * 60)}px`,
                        } as React.CSSProperties}
                    />
                )
            })}
        </div>
    )
}
