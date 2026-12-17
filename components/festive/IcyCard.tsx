import { useId } from 'react'
import { IcicleEdge } from '@/components/festive/IcicleEdge'

/**
 * Ices over a rounded-3xl card: a snow drift lying along the top, icicles hanging
 * from it, and frost creeping in from the edges. Put it inside the card's
 * `relative` box, after the content; give the content about 48px of top padding
 * so the icicles hang clear of it. It never takes clicks.
 */
export function IcyCard() {
    const id = useId().replace(/:/g, '')
    const drift = 'M0 11 Q16 18 34 13 Q52 6 72 12 Q92 20 112 14 Q130 7 150 12 Q168 17 180 11'
    return (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-20 overflow-hidden rounded-3xl">
            {/* Frost: an icy rim, and a cold haze under the snow */}
            <div
                className="absolute inset-0 rounded-3xl"
                style={{ boxShadow: 'inset 0 0 0 1.5px rgba(147,197,253,0.75), inset 0 0 26px rgba(125,211,252,0.38)' }}
            />
            <div className="absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-sky-300/30 to-transparent" />
            <IcicleEdge className="absolute inset-x-0 top-2.5" />
            <svg width="100%" height="22" className="absolute inset-x-0 top-0 block">
                <defs>
                    <pattern id={`drift-${id}`} width="180" height="22" patternUnits="userSpaceOnUse">
                        <path d={`${drift} V0 H0 Z`} fill="#ffffff" />
                        <path d={drift} fill="none" stroke="#93c5fd" strokeWidth="1.2" />
                    </pattern>
                </defs>
                <rect width="100%" height="22" fill={`url(#drift-${id})`} />
            </svg>
        </div>
    )
}
