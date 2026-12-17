import { cn } from '@/lib/utils'

/** A blue bauble on a string. Position the wrapper; it swings from its top edge. */
export function Bauble({ className, string = 22 }: { className?: string; string?: number }) {
    return (
        <span aria-hidden="true" className={cn('pointer-events-none absolute xmas-swing flex flex-col items-center', className)}>
            <span className="w-px bg-slate-400/70" style={{ height: string }} />
            <svg viewBox="0 0 24 28" className="w-5 h-6 -mt-px drop-shadow-md">
                <rect x="9" y="0" width="6" height="5" rx="1" fill="#d4a017" />
                <circle cx="12" cy="16" r="11" fill="#1d4ed8" />
                <circle cx="12" cy="16" r="11" fill="url(#bauble-shine)" />
                <ellipse cx="8" cy="11" rx="3" ry="2" fill="#ffffff" opacity="0.55" />
                <defs>
                    <radialGradient id="bauble-shine" cx="0.35" cy="0.3" r="0.8">
                        <stop offset="0" stopColor="#60a5fa" stopOpacity="0.9" />
                        <stop offset="1" stopColor="#1e3a8a" stopOpacity="0.9" />
                    </radialGradient>
                </defs>
            </svg>
        </span>
    )
}

/** A gold star on a string. */
export function HangingStar({ className, string = 14 }: { className?: string; string?: number }) {
    return (
        <span aria-hidden="true" className={cn('pointer-events-none absolute xmas-swing xmas-swing-slow flex flex-col items-center', className)}>
            <span className="w-px bg-slate-400/70" style={{ height: string }} />
            <svg viewBox="0 0 24 24" className="w-5 h-5 -mt-px drop-shadow-md">
                <path
                    d="M12 1.5 L14.9 8.3 L22.2 8.9 L16.6 13.7 L18.3 20.9 L12 17.1 L5.7 20.9 L7.4 13.7 L1.8 8.9 L9.1 8.3 Z"
                    fill="#f5d77a"
                    stroke="#b8860b"
                    strokeWidth="1"
                    strokeLinejoin="round"
                />
            </svg>
        </span>
    )
}

/**
 * The pair the screenshots show: a bauble near the left of a header and a star near
 * the right, both hanging below its bottom edge. Put it inside a `relative` header.
 */
export function HangingOrnaments({ className }: { className?: string }) {
    return (
        <span aria-hidden="true" className={cn('pointer-events-none absolute inset-x-0 top-full h-0', className)}>
            <Bauble className="left-[9%] top-0" />
            <HangingStar className="right-[11%] top-0" />
        </span>
    )
}
