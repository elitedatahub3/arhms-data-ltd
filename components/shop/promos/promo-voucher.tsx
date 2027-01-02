'use client'

/**
 * A promo code drawn as a recharge card: the shop's own colour on the left, a
 * torn edge, and the code on a scratch panel. Used wherever an owner meets a
 * code (the list, the builder's live preview, the win-back picker), so a code
 * always looks like the same object.
 */
import { cn } from '@/lib/utils'
import type { PromoDiscountType } from '@/lib/shop-promo-rules'

const FALLBACK_COLOR = '#0f766e'

/** Black or white, whichever reads better on the shop's colour. */
function inkOn(hex: string): string {
    const channel = (i: number) => {
        const c = parseInt(hex.slice(i, i + 2), 16) / 255
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
    }
    const luminance = 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5)
    return luminance > 0.179 ? '#000000' : '#ffffff'
}

export function formatOff(type: PromoDiscountType, value: number): string {
    const n = Number.isInteger(value) ? String(value) : value.toFixed(2)
    return type === 'percent' ? `${n}%` : `GH₵${n}`
}

// The half-circles bitten out of the top and bottom edge where the card tears.
const TORN = 'radial-gradient(circle 9px at 62% 0, transparent 98%, #000) top / 100% 51% no-repeat, radial-gradient(circle 9px at 62% 100%, transparent 98%, #000) bottom / 100% 51% no-repeat'

export function PromoVoucher({
    shopName, brandColor, code, type, value, note, muted = false, reveal = false, className,
}: {
    shopName: string
    brandColor: string | null
    code: string
    type: PromoDiscountType
    value: number
    /** One line under the amount, e.g. "Ends 31 Jan". */
    note?: string
    /** Paused or ended: still readable, clearly not live. */
    muted?: boolean
    /** Play the scratch once, for a code that was just made. */
    reveal?: boolean
    className?: string
}) {
    const color = /^#[0-9a-f]{6}$/i.test(brandColor || '') ? brandColor! : FALLBACK_COLOR
    const ink = inkOn(color)

    return (
        <div
            className={cn('relative flex h-32 w-full select-none overflow-hidden rounded-lg transition-[filter,opacity]', muted && 'opacity-60 grayscale', className)}
            style={{ backgroundColor: color, color: ink, WebkitMask: TORN, mask: TORN }}
        >
            <div className="flex w-[62%] min-w-0 flex-col justify-between p-4">
                <p className="truncate text-xs font-semibold opacity-90">{shopName}</p>
                <div>
                    <p className="font-heading text-[2.1rem] font-black leading-none tracking-tight tabular-nums">
                        {value > 0 ? formatOff(type, value) : '–'}
                        <span className="ml-1.5 text-base font-bold tracking-normal">off</span>
                    </p>
                    <p className="mt-1.5 line-clamp-2 text-xs leading-snug opacity-90">{note || 'All bundles'}</p>
                </div>
            </div>

            <div className="my-4 w-0 border-l-2 border-dashed opacity-40" style={{ borderColor: ink }} aria-hidden />

            <div className="flex min-w-0 flex-1 items-center justify-center p-3">
                <div
                    className="relative w-full overflow-hidden rounded-xs px-1.5 py-3 text-center"
                    style={{
                        backgroundColor: '#eceff3',
                        backgroundImage: 'repeating-linear-gradient(118deg, rgba(71,85,105,.13) 0 2px, transparent 2px 6px)',
                        color: '#0b1220',
                    }}
                >
                    <p className={cn('break-all font-heading font-black leading-tight', code.length > 12 ? 'text-[9px]' : code.length > 9 ? 'text-[11px]' : code.length > 6 ? 'text-sm' : 'text-lg')}>
                        {code || 'CODE'}
                    </p>
                    {reveal && <span aria-hidden className="promo-scratch absolute bottom-0 left-0 right-0 top-0" />}
                </div>
            </div>

            {reveal && (
                <style>{`
                    .promo-scratch { background: linear-gradient(118deg, #94a3b8, #cbd5e1 45%, #94a3b8); animation: promo-scratch 1.1s .35s steps(9) forwards; }
                    @keyframes promo-scratch { to { clip-path: polygon(100% 0, 100% 0, 100% 100%, 100% 100%); } from { clip-path: polygon(0 0, 100% 0, 100% 100%, 0 100%); } }
                    @media (prefers-reduced-motion: reduce) { .promo-scratch { display: none; } }
                `}</style>
            )}
        </div>
    )
}
