import { useId } from 'react'
import { cn } from '@/lib/utils'

/**
 * A Santa hat to perch on a logo or avatar. The caller positions it: put the logo
 * in a `relative` box and give the hat something like
 * `absolute -top-3 -right-3 w-8 rotate-[18deg]`. It never takes clicks.
 */
export function SantaHat({ className }: { className?: string }) {
    const id = useId().replace(/:/g, '')
    return (
        <svg
            aria-hidden="true"
            viewBox="0 0 64 56"
            className={cn('pointer-events-none select-none drop-shadow-md', className)}
        >
            <defs>
                <linearGradient id={`hat-red-${id}`} x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0" stopColor="#f43f5e" />
                    <stop offset="1" stopColor="#b91c1c" />
                </linearGradient>
                <linearGradient id={`hat-fur-${id}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#ffffff" />
                    <stop offset="1" stopColor="#e2e8f0" />
                </linearGradient>
            </defs>
            {/* Body, flopping over to the right */}
            <path
                d="M8 42 C 9 22 24 7 41 8 C 52 9 59 17 58 30 C 54 23 47 20 41 23 C 35 27 34 35 36 42 Z"
                fill={`url(#hat-red-${id})`}
            />
            {/* Fold shading */}
            <path d="M41 23 C 47 20 54 23 58 30 C 52 27 46 26 41 23 Z" fill="#7f1d1d" opacity="0.35" />
            {/* Fur band */}
            <rect x="3" y="38" width="40" height="13" rx="6.5" fill={`url(#hat-fur-${id})`} stroke="#cbd5e1" strokeWidth="0.8" />
            {/* Pompom */}
            <circle cx="57" cy="32" r="6.5" fill={`url(#hat-fur-${id})`} stroke="#cbd5e1" strokeWidth="0.8" />
        </svg>
    )
}
