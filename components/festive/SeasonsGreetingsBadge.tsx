import { cn } from '@/lib/utils'

/** The gold "★ SEASON'S GREETINGS" pill. */
export function SeasonsGreetingsBadge({ className, label = "Season's Greetings" }: { className?: string; label?: string }) {
    return (
        <span
            className={cn(
                'inline-flex items-center gap-2 rounded-full px-4 py-1.5',
                'border border-[#d4a017]/70 bg-gradient-to-b from-[#fffaf0] to-[#fdf0c8]',
                'dark:from-[#2a2208] dark:to-[#1c1606] dark:border-[#d4a017]/50',
                'shadow-[0_2px_10px_rgba(212,160,23,0.25)]',
                className,
            )}
        >
            <svg aria-hidden="true" viewBox="0 0 24 24" className="w-4 h-4 shrink-0">
                <path
                    d="M12 1.5 L14.9 8.3 L22.2 8.9 L16.6 13.7 L18.3 20.9 L12 17.1 L5.7 20.9 L7.4 13.7 L1.8 8.9 L9.1 8.3 Z"
                    fill="#e0b43c"
                    stroke="#8a6508"
                    strokeWidth="1"
                    strokeLinejoin="round"
                />
            </svg>
            <span className="text-[11px] font-black uppercase tracking-[0.22em] text-[#8a6508] dark:text-[#f5d77a]">
                {label}
            </span>
        </span>
    )
}
