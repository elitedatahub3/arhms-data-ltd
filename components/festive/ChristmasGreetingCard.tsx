'use client'

import { useId } from 'react'
import { Great_Vibes } from 'next/font/google'
import { cn } from '@/lib/utils'
import { IcicleEdge } from '@/components/festive/IcicleEdge'

// Script face for the "Merry Christmas!" title only. next/font self-hosts it, and
// the browser downloads it only when this card is on screen.
const script = Great_Vibes({ weight: '400', subsets: ['latin'], display: 'swap' })

/** A decorated tree: tiers of pine, baubles, a string of twinkling lights, a star. */
function ChristmasTree({ className }: { className?: string }) {
    const id = useId().replace(/:/g, '')
    const baubles: Array<[number, number, string]> = [
        [44, 40, '#ef4444'], [58, 47, '#f5d77a'], [37, 58, '#3b82f6'], [62, 64, '#ef4444'],
        [48, 70, '#f5d77a'], [31, 80, '#ef4444'], [70, 82, '#3b82f6'], [52, 88, '#ef4444'],
    ]
    const lights: Array<[number, number]> = [
        [40, 33], [50, 36], [58, 39], [34, 51], [46, 54], [57, 56], [67, 58],
        [29, 71], [41, 74], [54, 76], [66, 77], [76, 79], [25, 92], [39, 95], [55, 96], [72, 95],
    ]
    // Every other light on its own sheet. Two sheets fading in turn look like many
    // lights twinkling, but only two things move and the tree is never repainted.
    const sheet = (odd: number) => (
        <svg viewBox="0 0 100 120" className={cn('absolute inset-0 h-full w-full overflow-visible xmas-twinkle', odd && 'xmas-twinkle-alt')}>
            {lights.filter((_, i) => i % 2 === odd).map(([x, y]) => (
                <circle key={`${x}-${y}`} cx={x} cy={y} r="1.4" fill="#fffbeb" />
            ))}
        </svg>
    )
    return (
        <div aria-hidden="true" className={cn('relative', className)}>
        <svg viewBox="0 0 100 120" className="block w-full overflow-visible">
            <defs>
                <linearGradient id={`pine-${id}`} x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0" stopColor="#22c55e" />
                    <stop offset="0.55" stopColor="#15803d" />
                    <stop offset="1" stopColor="#14532d" />
                </linearGradient>
                <radialGradient id={`glow-${id}`}>
                    <stop offset="0" stopColor="#fde68a" stopOpacity="0.9" />
                    <stop offset="1" stopColor="#fde68a" stopOpacity="0" />
                </radialGradient>
            </defs>
            {/* Tree skirt and trunk */}
            <ellipse cx="50" cy="112" rx="30" ry="5" fill="#b91c1c" />
            <ellipse cx="50" cy="111" rx="26" ry="3" fill="#dc2626" />
            <rect x="45" y="100" width="10" height="11" rx="1.5" fill="#78350f" />
            {/* Pine tiers, back to front */}
            <path d="M50 20 L76 62 L24 62 Z" fill={`url(#pine-${id})`} />
            <path d="M50 38 L84 84 L16 84 Z" fill={`url(#pine-${id})`} />
            <path d="M50 58 L92 104 L8 104 Z" fill={`url(#pine-${id})`} />
            {/* Snow on the tier edges */}
            <path d="M24 62 Q 37 58 50 62 Q 63 58 76 62" stroke="#ffffff" strokeWidth="2.2" fill="none" strokeLinecap="round" opacity="0.9" />
            <path d="M16 84 Q 33 79 50 84 Q 67 79 84 84" stroke="#ffffff" strokeWidth="2.2" fill="none" strokeLinecap="round" opacity="0.9" />
            <path d="M8 104 Q 29 99 50 104 Q 71 99 92 104" stroke="#ffffff" strokeWidth="2.4" fill="none" strokeLinecap="round" opacity="0.9" />
            {/* Baubles */}
            {baubles.map(([x, y, c], i) => (
                <g key={i}>
                    <circle cx={x} cy={y} r="3.2" fill={c} />
                    <circle cx={x - 1} cy={y - 1} r="1" fill="#ffffff" opacity="0.7" />
                </g>
            ))}
            {/* Star with a halo */}
            <circle cx="50" cy="16" r="13" fill={`url(#glow-${id})`} />
            <path
                d="M50 5 L52.9 12.4 L60.8 12.8 L54.6 17.7 L56.7 25.4 L50 21 L43.3 25.4 L45.4 17.7 L39.2 12.8 L47.1 12.4 Z"
                fill="#facc15"
                stroke="#a16207"
                strokeWidth="0.8"
                strokeLinejoin="round"
            />
        </svg>
        {sheet(0)}
        {sheet(1)}
        </div>
    )
}

/**
 * A Christmas greeting signed by `from`: ARHMS on the dashboard, the shop's own
 * name on its storefront banner. A frosted navy card with icicles along the
 * top, "Merry Christmas!" in gold script, a short message and a decorated tree.
 */
export function ChristmasGreetingCard({ className, from = 'ARHMS TECHNOLOGIES' }: { className?: string; from?: string }) {
    return (
        <div
            className={cn(
                'relative overflow-hidden rounded-3xl text-left border border-white/10 shadow-lg',
                'bg-[radial-gradient(120%_140%_at_0%_0%,#2b4a7a_0%,#1b3159_45%,#0f1d3a_100%)]',
                className,
            )}
        >
            {/* Frost speckle */}
            <div
                aria-hidden="true"
                className="absolute inset-0 opacity-[0.18]"
                style={{
                    backgroundImage:
                        'radial-gradient(rgba(255,255,255,0.9) 0.6px, transparent 0.8px), radial-gradient(rgba(255,255,255,0.6) 0.5px, transparent 0.7px)',
                    backgroundSize: '7px 7px, 11px 11px',
                    backgroundPosition: '0 0, 3px 5px',
                }}
            />
            <IcicleEdge garland height={28} className="absolute inset-x-0 top-0" />

            <div className="relative flex items-center gap-3 px-5 pt-9 pb-5 sm:px-7">
                <div className="min-w-0 flex-1">
                    <p
                        className={cn(
                            script.className,
                            'text-[clamp(1.4rem,7.4vw,2.1rem)] sm:text-5xl leading-tight whitespace-nowrap text-[#e8c35a]',
                        )}
                    >
                        Merry Christmas!
                    </p>
                    <p className="mt-1.5 text-[13px] sm:text-[15px] leading-relaxed text-white/80 break-words">
                        From all of us at <span className="font-bold text-white">{from}</span>, we wish you a joyful Christmas and a prosperous New Year.
                    </p>
                </div>
                <ChristmasTree className="w-[4.5rem] sm:w-24 shrink-0" />
            </div>
        </div>
    )
}
