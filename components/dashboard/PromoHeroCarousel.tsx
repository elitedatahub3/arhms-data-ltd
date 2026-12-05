'use client'

import { useEffect, useMemo, useRef, useState, useCallback } from 'react'
import Link from '@/components/intent-link'
import {
    UserPlus,
    Smartphone,
    Wifi,
    Phone,
    GraduationCap,
    ShieldCheck,
    Search,
    Receipt,
    ChevronLeft,
    ChevronRight,
    ArrowRight,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { CAROUSEL_LOGOS } from './carousel-logos'

interface PromoHeroCarouselProps {
    role?: string | null
    phoneVerified?: boolean
}

interface Slide {
    key: string
    badgeIcon: typeof UserPlus
    badgeLabel: string
    title: string
    description: string
    ctaLabel: string
    href: string
    /** Brand colours blended left to right into soft vertical bands. */
    bands: string[]
    /** Brand logo shown in a white tile on the right instead of the badge icon. */
    logo?: string
    /** For a logo drawn as a full square of colour (ECG): the tile takes that
     *  colour and the logo fills it edge to edge, so the tile's rounded corners
     *  trim the square instead of its hard corners showing inside a white tile. */
    logoFill?: string
}

// Bill slides open the bill page with that biller already picked. Shown on
// every dashboard, sub-agents' included.
const billSlide = (key: string, title: string, logo: string, bands: string[], logoFill?: string) => ({
    key: 'bill-' + key,
    badgeIcon: Receipt,
    badgeLabel: 'Bills',
    title,
    description: 'Pay your ' + title + ' bill straight from your wallet.',
    ctaLabel: 'Pay Now',
    href: '/dashboard/utilities?service=' + key,
    bands,
    logo,
    logoFill,
    show: () => true,
})

const ALL_SLIDES: (Slide & { show: (p: PromoHeroCarouselProps) => boolean })[] = [
    billSlide('ecg', 'ECG Prepaid', CAROUSEL_LOGOS.ecg, ['#6b6a12', '#1f2a7a', '#4a2240', '#8a1212', '#2b2a6e', '#6b6a12'], '#2e3192'),
    billSlide('ghanawater', 'Ghana Water', CAROUSEL_LOGOS.ghanawater, ['#5f6f7e', '#24496e', '#7a8590', '#8c9196', '#24496e', '#5f6f7e']),
    billSlide('dstv', 'DSTV', CAROUSEL_LOGOS.dstv, ['#06234a', '#0a5cc2', '#072a5c', '#1272e0', '#0a3d82', '#06234a']),
    billSlide('gotv', 'GOtv', CAROUSEL_LOGOS.gotv, ['#3a0606', '#7a0a0a', '#5c0808', '#1a1006', '#0b4a1c', '#1f3a26']),
    billSlide('startimes', 'StarTimes TV', CAROUSEL_LOGOS.startimes, ['#0e4470', '#7a5a12', '#0b0b0b', '#060606', '#7a5a12', '#0e4470']),
    {
        key: 'recruit',
        badgeIcon: UserPlus,
        badgeLabel: 'Network',
        title: 'Recruit Sub-Agents',
        description: 'Recruit sellers under you and earn on every sale they make.',
        ctaLabel: 'Recruit Agents',
        href: '/dashboard/sub',
        bands: ['#7a1608', '#e8590c', '#9a2a0a', '#c2410c', '#5a1206'],
        show: (p) => p.role === 'agent' || p.role === 'dealer',
    },
    {
        key: 'ussd',
        badgeIcon: Smartphone,
        badgeLabel: 'USSD',
        title: 'Buy on USSD — no app, no data',
        description: 'Dial *713*9939# from your registered number and pay your role price instantly.',
        ctaLabel: 'Sell on USSD',
        href: '/dashboard/upgrade',
        bands: ['#25095e', '#6d3df0', '#3b1290', '#9b4dea', '#25095e'],
        show: () => true,
    },
    {
        key: 'data',
        badgeIcon: Wifi,
        badgeLabel: 'Data Bundles',
        title: 'MTN, Telecel & AT data',
        description: 'High-speed data packages at wholesale reseller rates.',
        ctaLabel: 'Buy Data',
        href: '/dashboard/data-packages',
        bands: ['#7a6a0a', '#8a1212', '#0f2a5c', '#047857', '#022c22'],
        show: () => true,
    },
    {
        key: 'airtime',
        badgeIcon: Phone,
        badgeLabel: 'Airtime',
        title: 'Instant airtime top-up',
        description: 'VTU airtime recharge for all networks with direct phone delivery.',
        ctaLabel: 'Buy Airtime',
        href: '/dashboard/airtime',
        bands: ['#0d1452', '#2457e6', '#13206e', '#3b82f6', '#0d1452'],
        show: () => true,
    },
    {
        key: 'results-checker',
        badgeIcon: GraduationCap,
        badgeLabel: 'Results Checker',
        title: 'WAEC, BECE & WASSCE vouchers',
        description: 'Purchase results checker vouchers instantly, delivered as codes.',
        ctaLabel: 'Buy Vouchers',
        href: '/dashboard/results-checker',
        bands: ['#4a0717', '#d6224f', '#6a0a22', '#b91c3c', '#3b0614'],
        show: () => true,
    },
    {
        key: 'mtn-registration',
        badgeIcon: Search,
        badgeLabel: 'MTN Check',
        title: 'Check MTN registration',
        description: 'See which MTN numbers are registered for data before you order — avoid delays.',
        ctaLabel: 'Check Numbers',
        href: '/dashboard/mtn-registration',
        bands: ['#6a3a03', '#c98a06', '#7a4a05', '#d9a40a', '#5a2e03'],
        show: () => true,
    },
    {
        key: 'verify',
        badgeIcon: ShieldCheck,
        badgeLabel: 'Verify',
        title: 'Verify your phone number',
        description: 'Verified numbers get instant delivery on every order — no manual review delays.',
        ctaLabel: 'Verify Now',
        href: '/auth/verify-phone',
        bands: ['#3b0614', '#b91c3c', '#4a0a1c', '#9f1239', '#3b0614'],
        show: (p) => !p.phoneVerified,
    },
]

// Soft vertical bands, evenly spaced, as in the brand banners.
const bandsBackground = (bands: string[]) =>
    `linear-gradient(90deg, ${bands.map((c, i) => `${c} ${Math.round((i / (bands.length - 1)) * 100)}%`).join(', ')})`

// Logos are inlined (carousel-logos.ts), so none waits on the network. They are
// still decoded up front: only three slides are mounted, and decoding as a slide
// came in could leave its tile blank for a frame.
const LOGOS = ALL_SLIDES.flatMap((s) => (s.logo ? [s.logo] : []))
let logosPreloaded = false
function preloadLogos() {
    if (logosPreloaded || typeof window === 'undefined') return
    logosPreloaded = true
    for (const src of LOGOS) {
        const img = new Image()
        img.src = src
    }
}

const AUTO_ADVANCE_MS = 5000

export function PromoHeroCarousel({ role, phoneVerified }: PromoHeroCarouselProps) {
    const slides = useMemo(
        () => ALL_SLIDES.filter((s) => s.show({ role, phoneVerified })),
        [role, phoneVerified]
    )
    const n = slides.length

    // Only three slides are ever mounted: previous, current and next, each its
    // own small layer. iOS Safari dropped tiles (black areas) when the whole
    // strip of slides was one wide translated layer.
    //
    // A move animates `shift` to -1 (next) or +1 (previous); when it ends the
    // current index advances and shift snaps back to 0 with no transition,
    // which looks identical, so the loop is seamless. `jump` lets a dot slide
    // straight to any slide by standing it in as the neighbour.
    const [current, setCurrent] = useState(0)
    const [shift, setShift] = useState(0)
    const [jump, setJump] = useState<number | null>(null)
    const [animate, setAnimate] = useState(true)
    const [dragDx, setDragDx] = useState(0)
    const moving = useRef(false)
    const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)
    const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
    const state = useRef({ current, shift, jump })
    state.current = { current, shift, jump }

    useEffect(() => { preloadLogos() }, [])

    useEffect(() => {
        setCurrent(0); setShift(0); setJump(null)
        moving.current = false
    }, [n])

    // Re-enable the transition a frame after an instant snap.
    useEffect(() => {
        if (animate) return
        let inner = 0
        const outer = requestAnimationFrame(() => {
            inner = requestAnimationFrame(() => setAnimate(true))
        })
        return () => {
            cancelAnimationFrame(outer)
            cancelAnimationFrame(inner)
        }
    }, [animate])

    // End of a move. Runs on transitionend, with a timer as backup because a
    // hidden tab may never fire the event and the carousel would stay locked.
    const settle = useCallback(() => {
        if (settleTimer.current) { clearTimeout(settleTimer.current); settleTimer.current = null }
        if (!moving.current) return
        moving.current = false
        const s = state.current
        if (s.shift === 0) return
        const nextIndex = s.jump ?? (s.current - s.shift + n) % n
        setAnimate(false)
        setCurrent(nextIndex)
        setShift(0)
        setJump(null)
    }, [n])

    // dir: +1 = forward (slides move left), -1 = back.
    const move = useCallback((dir: 1 | -1, to: number | null = null) => {
        if (n <= 1 || moving.current) return
        moving.current = true
        setJump(to)
        setAnimate(true)
        setShift(-dir)
        if (settleTimer.current) clearTimeout(settleTimer.current)
        settleTimer.current = setTimeout(settle, 700)
    }, [n, settle])

    const startTimer = useCallback(() => {
        if (timerRef.current) clearInterval(timerRef.current)
        if (n <= 1) return
        timerRef.current = setInterval(() => move(1), AUTO_ADVANCE_MS)
    }, [n, move])

    useEffect(() => {
        startTimer()
        return () => {
            if (timerRef.current) clearInterval(timerRef.current)
            if (settleTimer.current) clearTimeout(settleTimer.current)
        }
    }, [startTimer])

    const handleNav = (i: number) => {
        if (i !== current) move(i > current ? 1 : -1, i)
        startTimer()
    }
    const prev = () => { move(-1); startTimer() }
    const next = () => { move(1); startTimer() }

    // Swipe on touch, drag with a mouse: the slides follow the finger, and a
    // move past 40px changes slide on release; anything shorter is a tap.
    const dragStart = useRef<{ x: number; y: number; horizontal: boolean | null } | null>(null)
    const dragged = useRef(false)
    const onPointerDown = (e: React.PointerEvent) => {
        if (n <= 1 || moving.current) return
        if ((e.target as HTMLElement).closest('button')) return
        dragStart.current = { x: e.clientX, y: e.clientY, horizontal: null }
        dragged.current = false
    }
    const onPointerMove = (e: React.PointerEvent) => {
        const s = dragStart.current
        if (!s) return
        const dx = e.clientX - s.x
        const dy = e.clientY - s.y
        if (s.horizontal === null && (Math.abs(dx) > 6 || Math.abs(dy) > 6)) {
            s.horizontal = Math.abs(dx) > Math.abs(dy)
            if (!s.horizontal) { dragStart.current = null; return }
            if (timerRef.current) clearInterval(timerRef.current)
        }
        if (s.horizontal) setDragDx(dx)
    }
    const endDrag = (e?: React.PointerEvent) => {
        const s = dragStart.current
        dragStart.current = null
        if (!s || !s.horizontal) { setDragDx(0); return }
        const dx = e ? e.clientX - s.x : dragDx
        setDragDx(0)
        if (Math.abs(dx) > 40) {
            dragged.current = true
            move(dx < 0 ? 1 : -1)
        }
        startTimer()
    }
    // Swallow the click that ends a drag so it does not open the slide's link.
    const onClickCapture = (e: React.MouseEvent) => {
        if (dragged.current) {
            e.preventDefault()
            e.stopPropagation()
            dragged.current = false
        }
    }

    if (n === 0) return null

    // The dots move as soon as a slide starts moving, not when it lands.
    const activeDot = shift === 0 ? current : (jump ?? (current - shift + n) % n)

    const slots: { offset: number; index: number }[] =
        n === 1
            ? [{ offset: 0, index: 0 }]
            : [
                  { offset: -1, index: shift === 1 && jump !== null ? jump : (current - 1 + n) % n },
                  { offset: 0, index: current },
                  { offset: 1, index: shift === -1 && jump !== null ? jump : (current + 1) % n },
              ]

    // Key each layer by its slide, so a slide keeps its element (and its
    // already-decoded logo) as it moves from neighbour to current. Swapping the
    // src on a reused element flashed an empty white tile. A dot jump can put
    // one slide in two slots; fall back to position keys for that one move.
    const slotKeys = slots.map((s) => slides[s.index].key)
    const keyBySlide = new Set(slotKeys).size === slotKeys.length

    return (
        <div className="w-full">
        <div
            className="group/carousel relative w-full h-48 sm:h-52 overflow-hidden rounded-3xl shadow-[0_10px_28px_-14px_rgba(15,23,42,0.6)] select-none touch-pan-y isolate [transform:translateZ(0)]"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={endDrag}
            onPointerLeave={() => endDrag()}
            onPointerCancel={() => endDrag()}
            onClickCapture={onClickCapture}
            onKeyDown={(e) => {
                if (e.key === 'ArrowLeft') prev()
                else if (e.key === 'ArrowRight') next()
            }}
            role="region"
            aria-roledescription="carousel"
        >
            {slots.map(({ offset, index }) => {
                const slide = slides[index]
                const live = offset === 0
                return (
                    <div
                        key={keyBySlide ? slide.key : 'slot' + offset}
                        className="absolute inset-0 will-change-transform"
                        style={{
                            transform: `translate3d(calc(${(offset + shift) * 100}% + ${dragDx}px), 0, 0)`,
                            transition: animate && dragDx === 0 ? 'transform 500ms cubic-bezier(0.22, 0.61, 0.36, 1)' : 'none',
                        }}
                        onTransitionEnd={live ? (e) => { if (e.target === e.currentTarget) settle() } : undefined}
                        aria-hidden={!live}
                    >
                        <div className="relative h-full w-full overflow-hidden" style={{ background: bandsBackground(slide.bands) }}>
                            {/* Plain gradients only: blur and backdrop filters drop
                                tiles on iOS inside moving layers. A light shade on the
                                left keeps the white text readable on bright bands. */}
                            <div className="absolute pointer-events-none inset-0 bg-gradient-to-r from-black/30 via-black/10 to-transparent" />
                            <div className="absolute pointer-events-none inset-0 bg-gradient-to-b from-white/[0.06] to-black/20" />

                            {/* Right-hand tile: the brand logo, or the slide's icon. */}
                            <div className="absolute z-10 right-5 sm:right-20 top-1/2 -translate-y-1/2">
                                {slide.logo && slide.logoFill ? (
                                    // Drawn as the tile's own background, not a scaled <img>:
                                    // a transformed image inside a rounded, clipped tile in a
                                    // moving layer did not paint on phones (WebKit), leaving
                                    // a plain navy square. 112% crops the file's light edge.
                                    <div
                                        role="img"
                                        aria-hidden
                                        className="w-[4.5rem] h-[4.5rem] sm:w-20 sm:h-20 rounded-2xl ring-2 ring-white/90 shadow-[0_10px_24px_-8px_rgba(0,0,0,0.55)]"
                                        style={{
                                            backgroundColor: slide.logoFill,
                                            backgroundImage: `url(${slide.logo})`,
                                            backgroundSize: '112%',
                                            backgroundPosition: 'center',
                                            backgroundRepeat: 'no-repeat',
                                        }}
                                    />
                                ) : slide.logo ? (
                                    <div
                                        className="w-[4.5rem] h-[4.5rem] sm:w-20 sm:h-20 rounded-2xl overflow-hidden bg-white p-1.5 shadow-[0_10px_24px_-8px_rgba(0,0,0,0.55)] flex items-center justify-center"
                                    >
                                        {/* eslint-disable-next-line @next/next/no-img-element */}
                                        <img
                                            src={slide.logo}
                                            alt=""
                                            draggable={false}
                                            loading="eager"
                                            className="w-full h-full object-contain"
                                        />
                                    </div>
                                ) : (
                                    <div className="w-[4.5rem] h-[4.5rem] sm:w-20 sm:h-20 rounded-2xl bg-white shadow-[0_10px_24px_-8px_rgba(0,0,0,0.55)] flex items-center justify-center">
                                        <slide.badgeIcon className="w-8 h-8 sm:w-9 sm:h-9" style={{ color: slide.bands[1] }} strokeWidth={2} />
                                    </div>
                                )}
                            </div>

                            <div className="relative z-10 h-full flex flex-col justify-center pl-5 pr-28 sm:pl-16 sm:pr-44">
                                <span className="self-start inline-flex items-center gap-1.5 rounded-full bg-white/20 px-2.5 py-1 text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-white mb-3">
                                    <slide.badgeIcon className="w-3.5 h-3.5" />
                                    {slide.badgeLabel}
                                </span>
                                <h3 className="text-lg sm:text-2xl leading-tight font-extrabold text-white tracking-tight mb-1">
                                    {slide.title}
                                </h3>
                                <p className="text-xs sm:text-sm text-white/85 leading-snug mb-4 max-w-md line-clamp-2">
                                    {slide.description}
                                </p>
                                <Link href={slide.href} draggable={false} tabIndex={live ? 0 : -1} className="self-start group/cta">
                                    <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs sm:text-sm font-bold text-slate-900 shadow-[0_6px_16px_-6px_rgba(0,0,0,0.45)] transition-transform group-hover/cta:scale-[1.03] active:scale-95">
                                        {slide.ctaLabel}
                                        <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover/cta:translate-x-0.5" />
                                    </span>
                                </Link>
                            </div>
                        </div>
                    </div>
                )
            })}

            {slides.length > 1 && (
                <>
                    <button
                        type="button"
                        aria-label="Previous slide"
                        onClick={prev}
                        className="hidden sm:flex absolute left-3 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-black/25 hover:bg-black/45 text-white items-center justify-center transition"
                    >
                        <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                        type="button"
                        aria-label="Next slide"
                        onClick={next}
                        className="hidden sm:flex absolute right-3 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-black/25 hover:bg-black/45 text-white items-center justify-center transition"
                    >
                        <ChevronRight className="w-4 h-4" />
                    </button>
                </>
            )}

        </div>

            {slides.length > 1 && (
                <div className="mt-2.5 flex items-center justify-center gap-1.5">
                    {slides.map((slide, i) => (
                        <button
                            key={slide.key}
                            type="button"
                            aria-label={`Show ${slide.title}`}
                            onClick={() => handleNav(i)}
                            className={cn(
                                'h-1.5 rounded-full transition-all duration-300',
                                i === activeDot
                                    ? 'w-5 bg-primary'
                                    : 'w-1.5 bg-slate-300 hover:bg-slate-400 dark:bg-slate-600 dark:hover:bg-slate-500'
                            )}
                        />
                    ))}
                </div>
            )}
        </div>
    )
}
