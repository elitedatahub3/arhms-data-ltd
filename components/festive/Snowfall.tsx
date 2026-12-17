'use client'

import { useEffect, useState } from 'react'
import { cn } from '@/lib/utils'

/**
 * One crystal's lines. `grow` widens every stroke: the same shape drawn wider
 * underneath is the flake's outline.
 */
function CrystalLines({ kind, grow = 0 }: { kind: number; grow?: number }) {
    return (
        <>
            {[0, 60, 120, 180, 240, 300].map(a => (
                <g key={a} transform={`rotate(${a})`}>
                    <line x1="0" y1="0" x2="0" y2="-10.5" strokeWidth={2.2 + grow} />
                    {kind === 0 && (
                        // Dendrite: two pairs of side branches
                        <>
                            <polyline points="-2.8,-6.4 0,-4.2 2.8,-6.4" strokeWidth={1.7 + grow} />
                            <polyline points="-2.2,-9.4 0,-7.8 2.2,-9.4" strokeWidth={1.5 + grow} />
                        </>
                    )}
                    {kind === 1 && (
                        // Star plate: a diamond at each tip
                        <path d="M0 -11 L1.6 -8.6 L0 -6.2 L-1.6 -8.6 Z" strokeWidth={1.5 + grow} fill="currentColor" />
                    )}
                    {kind === 2 && (
                        // Fern: long feathery branches
                        <>
                            <polyline points="-3.4,-6.6 0,-3.5 3.4,-6.6" strokeWidth={1.4 + grow} />
                            <polyline points="-2.6,-9 0,-6.5 2.6,-9" strokeWidth={1.4 + grow} />
                        </>
                    )}
                </g>
            ))}
            <circle r={2.6 + grow / 2} fill="currentColor" stroke="none" />
        </>
    )
}

/**
 * A pure white crystal in one of three designs, with its outline drawn as part
 * of the SVG. Not a CSS drop-shadow: that did not show on iPhone, where the
 * white flakes then vanished on white cards.
 */
function Crystal({ kind }: { kind: number }) {
    return (
        <svg viewBox="-13 -13 26 26" className="xmas-crystal w-full h-full overflow-visible">
            <g stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" fill="none">
                <g className="xmas-crystal-edge"><CrystalLines kind={kind} grow={2.2} /></g>
                <g className="xmas-crystal-body"><CrystalLines kind={kind} /></g>
            </g>
        </svg>
    )
}

/**
 * Falling snow: crystal snowflakes that drift down like real snow.
 *
 * Each flake has three independent CSS animations, so no two move alike:
 * - .xmas-flake    falls straight down at its own steady speed,
 * - .xmas-sway     drifts left and right, easing at each end,
 * - .xmas-crystal  turns slowly.
 * Small flakes are further away: slower and fainter. Colour comes from
 * .xmas-flake: pure white, outlined in light mode. Pure CSS,
 * no canvas and no per-frame JS.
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
        setFlakes(count ?? (scoped ? (small ? 14 : 22) : (small ? 20 : 32)))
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
                const depth = r(1) // 0 = far, 1 = near
                const size = Math.round(14 + depth * 13) // 14–27px
                const fallSecs = 16 - depth * 7 + r(2) * 3 // near flakes fall faster
                const swaySecs = 2.8 + r(3) * 2.4
                const spinSecs = 6 + r(4) * 8
                const spinDir = r(8) > 0.5 ? 'normal' : 'reverse'
                return (
                    <span
                        key={i}
                        className="xmas-flake"
                        style={{
                            left: `${(r(5) * 100).toFixed(2)}%`,
                            width: size,
                            height: size,
                            opacity: (0.85 + depth * 0.15).toFixed(2),
                            animationDuration: `${fallSecs.toFixed(1)}s`,
                            // Negative delay: the page opens mid-snowfall rather
                            // than with every flake starting at the top together.
                            animationDelay: `-${(r(6) * fallSecs).toFixed(1)}s`,
                        } as React.CSSProperties}
                    >
                        <span
                            className="xmas-sway"
                            style={{
                                animationDuration: `${swaySecs.toFixed(1)}s`,
                                animationDelay: `-${(r(7) * swaySecs).toFixed(1)}s`,
                                ['--xmas-sway' as string]: `${Math.round(10 + r(9) * 22)}px`,
                            } as React.CSSProperties}
                        >
                            <span
                                className="block w-full h-full"
                                style={{
                                    ['--xmas-spin' as string]: `${spinSecs.toFixed(1)}s`,
                                    ['--xmas-spin-dir' as string]: spinDir,
                                } as React.CSSProperties}
                            >
                                <Crystal kind={i % 3} />
                            </span>
                        </span>
                    </span>
                )
            })}
        </div>
    )
}
