'use client'

import { useEffect, useMemo, useRef, useState, useCallback } from 'react'
import Link from 'next/link'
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
    gradientClass: string
    /** Colour of the soft light behind the right-hand tile. */
    glow: string
    /** Brand logo shown in a white tile on the right instead of the badge icon. */
    logo?: string
}

// Bill slides open the bill page with that biller already picked. Shown on
// every dashboard, sub-agents' included.
const billSlide = (key: string, title: string, logo: string, gradientClass: string, glow: string) => ({
    key: 'bill-' + key,
    badgeIcon: Receipt,
    badgeLabel: 'Utility Bills',
    title,
    description: 'Pay your ' + title + ' bill straight from your wallet.',
    ctaLabel: 'Pay Now',
    href: '/dashboard/utilities?service=' + key,
    gradientClass,
    glow,
    logo,
    show: () => true,
})

const ALL_SLIDES: (Slide & { show: (p: PromoHeroCarouselProps) => boolean })[] = [
    billSlide('ecg', 'ECG Prepaid', '/images/utilities/ecg.png', 'from-[#14246e] to-[#070d33]', 'rgba(245,179,1,0.45)'),
    billSlide('ghanawater', 'Ghana Water', '/images/utilities/ghanawater.png', 'from-[#0477b8] to-[#062a4f]', 'rgba(56,224,255,0.45)'),
    billSlide('dstv', 'DSTV', '/images/utilities/dstv.png', 'from-[#0a5cc2] to-[#04163a]', 'rgba(96,180,255,0.5)'),
    billSlide('gotv', 'GOtv', '/images/utilities/gotv.png', 'from-[#0e7a36] to-[#03200d]', 'rgba(170,240,60,0.4)'),
    billSlide('startimes', 'StarTimes TV', '/images/utilities/startimes.png', 'from-[#0d3f73] to-[#050f22]', 'rgba(255,150,40,0.45)'),
    {
        key: 'recruit',
        badgeIcon: UserPlus,
        badgeLabel: 'Network',
        title: 'Recruit Sub-Agents',
        description: 'Recruit sellers under you and earn on every sale they make.',
        ctaLabel: 'Recruit Agents',
        href: '/dashboard/sub',
        gradientClass: 'from-[#e8590c] to-[#7a1608]',
        glow: 'rgba(255,200,80,0.45)',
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
        gradientClass: 'from-[#6d3df0] to-[#25095e]',
        glow: 'rgba(236,140,255,0.45)',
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
        gradientClass: 'from-[#059669] to-[#022c22]',
        glow: 'rgba(110,255,190,0.4)',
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
        gradientClass: 'from-[#2457e6] to-[#0d1452]',
        glow: 'rgba(120,200,255,0.45)',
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
        gradientClass: 'from-[#d6224f] to-[#4a0717]',
        glow: 'rgba(255,170,190,0.4)',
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
        gradientClass: 'from-[#e0a106] to-[#7a3d03]',
        glow: 'rgba(255,240,150,0.5)',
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
        gradientClass: 'from-[#b91c3c] to-[#3b0614]',
        glow: 'rgba(255,190,120,0.4)',
        show: (p) => !p.phoneVerified,
    },
]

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

    return (
        <div
            className="group/carousel relative w-full h-52 sm:h-52 overflow-hidden rounded-3xl shadow-[0_12px_32px_-14px_rgba(15,23,42,0.55)] select-none touch-pan-y isolate [transform:translateZ(0)]"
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
                        key={offset}
                        className="absolute inset-0 will-change-transform"
                        style={{
                            transform: `translate3d(calc(${(offset + shift) * 100}% + ${dragDx}px), 0, 0)`,
                            transition: animate && dragDx === 0 ? 'transform 500ms cubic-bezier(0.22, 0.61, 0.36, 1)' : 'none',
                        }}
                        onTransitionEnd={live ? (e) => { if (e.target === e.currentTarget) settle() } : undefined}
                        aria-hidden={!live}
                    >
                        <div className={cn('relative h-full w-full overflow-hidden bg-gradient-to-br', slide.gradientClass)}>
                            {/* Decoration: plain gradients and borders only. Blur and
                                backdrop filters drop tiles on iOS inside moving layers. */}
                            <div
                                className="absolute pointer-events-none -right-20 sm:-right-24 top-1/2 -translate-y-1/2 w-72 h-72 sm:w-[26rem] sm:h-[26rem] rounded-full"
                                style={{ background: `radial-gradient(circle, ${slide.glow} 0%, transparent 65%)` }}
                            />
                            <div className="absolute pointer-events-none right-[-3.5rem] sm:right-2 top-1/2 -translate-y-1/2 w-56 h-56 rounded-full border border-white/15" />
                            <div className="absolute pointer-events-none right-[-6.5rem] sm:right-[-3rem] top-1/2 -translate-y-1/2 w-80 h-80 rounded-full border border-white/[0.08]" />
                            <div className="absolute pointer-events-none inset-0 opacity-[0.12] bg-[radial-gradient(rgba(255,255,255,0.9)_1px,transparent_1px)] [background-size:14px_14px] [mask-image:linear-gradient(115deg,black,transparent_45%)]" />
                            <div className="absolute pointer-events-none inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/40 to-transparent" />

                            {/* Right-hand tile: the brand logo, or the slide's icon on glass. */}
                            <div className="absolute z-10 right-5 sm:right-20 top-1/2 -translate-y-1/2">
                                {slide.logo ? (
                                    <div className="w-[4.5rem] h-[4.5rem] sm:w-24 sm:h-24 rotate-[5deg] rounded-[1.25rem] sm:rounded-3xl bg-white p-2 ring-4 ring-white/20 shadow-[0_18px_40px_-12px_rgba(0,0,0,0.6)] flex items-center justify-center">
                                        {/* eslint-disable-next-line @next/next/no-img-element */}
                                        <img src={slide.logo} alt="" draggable={false} className="w-full h-full object-contain" />
                                    </div>
                                ) : (
                                    <div className="w-[4.5rem] h-[4.5rem] sm:w-24 sm:h-24 rotate-[5deg] rounded-[1.25rem] sm:rounded-3xl bg-white/15 ring-1 ring-white/30 shadow-[0_18px_40px_-12px_rgba(0,0,0,0.5)] flex items-center justify-center">
                                        <slide.badgeIcon className="w-8 h-8 sm:w-10 sm:h-10 text-white drop-shadow" strokeWidth={1.75} />
                                    </div>
                                )}
                            </div>

                            <div className="relative z-10 h-full flex flex-col justify-center pl-5 pr-28 sm:pl-16 sm:pr-48 pb-5">
                                <span className="self-start inline-flex items-center gap-1.5 rounded-full bg-white/15 ring-1 ring-white/25 px-2.5 py-1 text-[10px] sm:text-[11px] font-bold uppercase tracking-[0.12em] text-white mb-2.5">
                                    <slide.badgeIcon className="w-3 h-3" />
                                    {slide.badgeLabel}
                                </span>
                                <h3 className="text-xl sm:text-[1.7rem] leading-tight font-black text-white tracking-tight mb-1 drop-shadow-sm">
                                    {slide.title}
                                </h3>
                                <p className="text-xs sm:text-sm text-white/80 font-medium leading-snug mb-3.5 max-w-md line-clamp-2">
                                    {slide.description}
                                </p>
                                <Link href={slide.href} draggable={false} tabIndex={live ? 0 : -1} className="self-start group/cta">
                                    <span className="inline-flex items-center gap-1.5 rounded-full bg-white pl-4 pr-3 py-2 text-xs sm:text-sm font-bold text-slate-900 shadow-[0_8px_20px_-6px_rgba(0,0,0,0.45)] transition-transform group-hover/cta:scale-[1.03] active:scale-95">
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
                        className="hidden sm:flex absolute left-3 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-white/15 ring-1 ring-white/25 hover:bg-white/30 text-white items-center justify-center transition opacity-70 group-hover/carousel:opacity-100"
                    >
                        <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                        type="button"
                        aria-label="Next slide"
                        onClick={next}
                        className="hidden sm:flex absolute right-3 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-white/15 ring-1 ring-white/25 hover:bg-white/30 text-white items-center justify-center transition opacity-70 group-hover/carousel:opacity-100"
                    >
                        <ChevronRight className="w-4 h-4" />
                    </button>
                </>
            )}

            {slides.length > 1 && (
                <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 rounded-full bg-black/20 px-2 py-1">
                    {slides.map((slide, i) => (
                        <button
                            key={slide.key}
                            type="button"
                            aria-label={`Show ${slide.title}`}
                            onClick={() => handleNav(i)}
                            className={cn(
                                'h-1.5 rounded-full bg-white transition-all duration-300',
                                i === activeDot ? 'w-5 opacity-100' : 'w-1.5 opacity-45 hover:opacity-75'
                            )}
                        />
                    ))}
                </div>
            )}
        </div>
    )
}
