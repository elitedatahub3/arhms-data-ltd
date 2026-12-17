import { useId } from 'react'
import { cn } from '@/lib/utils'

/** A glossy blue bauble on a string. Position the wrapper; it swings from its top. */
export function Bauble({ className, string = 34, small = false }: { className?: string; string?: number; small?: boolean }) {
    const id = useId().replace(/:/g, '')
    return (
        <span aria-hidden="true" className={cn('pointer-events-none absolute xmas-swing flex flex-col items-center', className)}>
            <span className="w-px bg-gradient-to-b from-[#d4a017] to-[#b8860b]" style={{ height: string }} />
            <svg viewBox="0 0 32 38" className={cn(small ? 'w-5 h-6' : 'w-7 h-[34px]', '-mt-px drop-shadow-[0_4px_6px_rgba(30,58,138,0.35)]')}>
                <defs>
                    <radialGradient id={`bauble-${id}`} cx="0.35" cy="0.35" r="0.75">
                        <stop offset="0" stopColor="#93c5fd" />
                        <stop offset="0.35" stopColor="#2563eb" />
                        <stop offset="0.85" stopColor="#1e3a8a" />
                        <stop offset="1" stopColor="#172554" />
                    </radialGradient>
                    <linearGradient id={`cap-${id}`} x1="0" y1="0" x2="1" y2="0">
                        <stop offset="0" stopColor="#8a6508" />
                        <stop offset="0.5" stopColor="#f5d77a" />
                        <stop offset="1" stopColor="#8a6508" />
                    </linearGradient>
                </defs>
                {/* Hook loop and cap */}
                <circle cx="16" cy="2.5" r="2" fill="none" stroke="#b8860b" strokeWidth="1" />
                <rect x="11" y="4" width="10" height="5" rx="1.2" fill={`url(#cap-${id})`} />
                {/* Ball */}
                <circle cx="16" cy="23" r="14" fill={`url(#bauble-${id})`} />
                {/* Rim reflection and highlight */}
                <path d="M5 26 A 11.5 11.5 0 0 0 27 26" fill="none" stroke="#bfdbfe" strokeOpacity="0.35" strokeWidth="1.2" />
                <ellipse cx="11" cy="17" rx="4" ry="2.6" fill="#ffffff" opacity="0.6" transform="rotate(-30 11 17)" />
                <circle cx="20.5" cy="14.5" r="1" fill="#ffffff" opacity="0.7" />
            </svg>
        </span>
    )
}

/** A metallic gold star on a string. */
export function HangingStar({ className, string = 22, small = false }: { className?: string; string?: number; small?: boolean }) {
    const id = useId().replace(/:/g, '')
    return (
        <span aria-hidden="true" className={cn('pointer-events-none absolute xmas-swing xmas-swing-slow flex flex-col items-center', className)}>
            <span className="w-px bg-gradient-to-b from-[#d4a017] to-[#b8860b]" style={{ height: string }} />
            <svg viewBox="0 0 28 28" className={cn(small ? 'w-5 h-5' : 'w-7 h-7', '-mt-1 drop-shadow-[0_3px_5px_rgba(138,101,8,0.4)]')}>
                <defs>
                    <linearGradient id={`star-${id}`} x1="0" y1="0" x2="1" y2="1">
                        <stop offset="0" stopColor="#fff3c4" />
                        <stop offset="0.45" stopColor="#f5d77a" />
                        <stop offset="1" stopColor="#b8860b" />
                    </linearGradient>
                </defs>
                <path
                    d="M14 2 L17.4 10 L26 10.7 L19.5 16.3 L21.5 24.8 L14 20.3 L6.5 24.8 L8.5 16.3 L2 10.7 L10.6 10 Z"
                    fill={`url(#star-${id})`}
                    stroke="#8a6508"
                    strokeWidth="0.8"
                    strokeLinejoin="round"
                />
                {/* Facet shine */}
                <path d="M14 4.5 L14 20.3 L8.5 16.3 Z" fill="#ffffff" opacity="0.18" />
            </svg>
        </span>
    )
}

/**
 * A bauble and a star hanging below a header's bottom edge. Put it inside a
 * `relative` header.
 *
 * - `spread`: bauble near the left, star near the right (landing nav).
 * - `both`: a pair on each side, as on the dashboard header. Strings are short,
 *   so the ornaments stay up among the icicles instead of covering the page
 *   title and its subtitle.
 */
export function HangingOrnaments({ className, placement = 'spread' }: { className?: string; placement?: 'spread' | 'both' }) {
    return (
        <span aria-hidden="true" className={cn('pointer-events-none absolute inset-x-0 top-full h-0', className)}>
            {placement === 'both' ? (
                <>
                    <HangingStar className="left-[5%] top-0" string={8} small />
                    <Bauble className="left-[15%] top-0" string={14} small />
                    <Bauble className="right-[22%] top-0" string={16} small />
                    <HangingStar className="right-[7%] top-0" string={10} small />
                </>
            ) : (
                <>
                    <Bauble className="left-[9%] top-0" />
                    <HangingStar className="right-[11%] top-0" />
                </>
            )}
        </span>
    )
}
