'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useTheme } from 'next-themes'
import {
    ArrowLeft, ArrowRight, Check, LogIn, Moon, ShoppingCart, Smartphone, Store, Sun,
    TrendingUp, Wallet, Zap,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { InstantLogo } from '@/components/InstantLogo'
import { BackgroundBubbles } from '@/components/background-bubbles'
import { cn } from '@/lib/utils'

/** Set once the user has been through the first-run screens (or skipped them). */
const ONBOARDED_KEY = 'arhms_app_onboarded_v1'
/** Set when the page was opened by the Play Store app (start URL has ?source=twa). */
const SOURCE_KEY = 'arhms_app_source'

type Step = 'loading' | 'theme' | 0 | 1 | 2 | 'welcome'
const SLIDE_COUNT = 3

function readFlag(key: string): string | null {
    try { return localStorage.getItem(key) } catch { return null }
}
function writeFlag(key: string, value: string) {
    try { localStorage.setItem(key, value) } catch { /* private mode: show again next time */ }
}

function formatCount(n: number): string {
    if (n >= 1_000_000) return `${Math.floor(n / 100_000) / 10}M+`
    if (n >= 1_000) return `${Math.floor(n / 1_000)}k+`
    return `${n}`
}

export function AppStartFlow({ guestUrl, deliveredOrders }: { guestUrl: string; deliveredOrders: number | null }) {
    const [step, setStep] = useState<Step>('loading')

    useEffect(() => {
        const params = new URLSearchParams(window.location.search)
        if (params.get('source') === 'twa') writeFlag(SOURCE_KEY, 'twa')
        setStep(readFlag(ONBOARDED_KEY) ? 'welcome' : 'theme')
    }, [])

    const finishIntro = () => {
        writeFlag(ONBOARDED_KEY, '1')
        setStep('welcome')
    }

    return (
        <div className="relative min-h-[100dvh] w-full overflow-hidden flex flex-col">
            <BackgroundBubbles />
            <div className="relative z-10 flex-1 flex flex-col w-full max-w-[440px] mx-auto px-5 py-6">
                {step === 'loading' && <Splash />}
                {step === 'theme' && <ThemeStep onContinue={() => setStep(0)} />}
                {typeof step === 'number' && (
                    <IntroSlides
                        index={step}
                        onIndex={i => setStep(i as Step)}
                        onBack={() => (step === 0 ? setStep('theme') : setStep((step - 1) as Step))}
                        onDone={finishIntro}
                    />
                )}
                {step === 'welcome' && <WelcomeStep guestUrl={guestUrl} deliveredOrders={deliveredOrders} />}
            </div>
        </div>
    )
}

function LogoTile({ size = 'md' }: { size?: 'sm' | 'md' | 'lg' }) {
    const dim = size === 'lg' ? 'w-32 h-32' : size === 'sm' ? 'w-16 h-16' : 'w-24 h-24'
    return (
        <div className={cn('relative rounded-3xl overflow-hidden bg-white shadow-[0_10px_40px_-10px_rgba(37,99,235,0.45)]', dim)}>
            <InstantLogo />
        </div>
    )
}

function Splash() {
    return (
        <div className="flex-1 flex items-center justify-center">
            <LogoTile size="md" />
        </div>
    )
}

/* ---------------------------------------------------------------- theme */

const THEME_OPTIONS = [
    { value: 'light', label: 'Light', hint: 'Bright and clean', Icon: Sun },
    { value: 'dark', label: 'Dark', hint: 'Easy on the eyes', Icon: Moon },
    { value: 'system', label: 'Follow phone', hint: 'Matches your phone', Icon: Smartphone },
] as const

function ThemePreview({ value }: { value: (typeof THEME_OPTIONS)[number]['value'] }) {
    const panel = (dark: boolean) => (
        <div className={cn('flex-1 h-full p-1.5 flex flex-col gap-1.5', dark ? 'bg-slate-900' : 'bg-slate-100')}>
            <div className="h-2 rounded-full bg-blue-500/80" />
            <div className="flex-1 rounded-md bg-blue-600" />
            <div className="flex gap-1.5 h-4">
                <div className={cn('flex-1 rounded', dark ? 'bg-slate-700' : 'bg-white')} />
                <div className={cn('flex-1 rounded', dark ? 'bg-slate-700' : 'bg-white')} />
            </div>
        </div>
    )
    return (
        <div className="h-28 w-full rounded-xl overflow-hidden flex border border-border/50">
            {value === 'light' && panel(false)}
            {value === 'dark' && panel(true)}
            {value === 'system' && <>{panel(false)}{panel(true)}</>}
        </div>
    )
}

function ThemeStep({ onContinue }: { onContinue: () => void }) {
    const { theme, setTheme } = useTheme()
    const selected = theme ?? 'system'

    return (
        <div className="flex-1 flex flex-col animate-slow-fade">
            <div className="flex-1 flex flex-col items-center justify-center text-center">
                <LogoTile size="sm" />
                <h1 className="mt-6 text-2xl font-black text-foreground tracking-tight">How should ARHMS look?</h1>
                <p className="mt-2 text-sm text-muted-foreground">
                    Tap one to try it. You can change this any time later.
                </p>

                <div className="mt-8 grid grid-cols-3 gap-3 w-full">
                    {THEME_OPTIONS.map(({ value, label, hint, Icon }) => {
                        const active = selected === value
                        return (
                            <button
                                key={value}
                                type="button"
                                onClick={() => setTheme(value)}
                                aria-pressed={active}
                                className={cn(
                                    'relative rounded-2xl border p-2 text-left transition-all bg-card/70 backdrop-blur',
                                    active ? 'border-blue-500 ring-2 ring-blue-500/40' : 'border-border/50'
                                )}
                            >
                                {active && (
                                    <span className="absolute -top-2 -right-2 z-10 h-6 w-6 rounded-full bg-blue-600 text-white flex items-center justify-center">
                                        <Check className="h-3.5 w-3.5" />
                                    </span>
                                )}
                                <ThemePreview value={value} />
                                <div className="mt-2 flex items-center gap-1 text-xs font-bold text-foreground">
                                    <Icon className="h-3.5 w-3.5" /> {label}
                                </div>
                                <div className="text-[10px] text-muted-foreground leading-tight">{hint}</div>
                            </button>
                        )
                    })}
                </div>
            </div>

            <Button size="lg" className="w-full h-12 rounded-2xl text-base font-bold" onClick={onContinue}>
                Continue <ArrowRight className="ml-2 h-4 w-4" />
            </Button>
        </div>
    )
}

/* ---------------------------------------------------------------- intro */

const SLIDES = [
    {
        title: 'Data in seconds',
        body: 'MTN, Telecel and AT bundles, sent fast to any number in Ghana.',
        art: <NetworksArt />,
    },
    {
        title: 'Top up once, buy all day',
        body: 'Load your wallet with Mobile Money, then buy data, airtime and bills in a tap.',
        art: <WalletArt />,
    },
    {
        title: 'Open your own shop',
        body: 'Get your own ARHMS shop link, set your prices and keep the profit on every sale.',
        art: <ShopArt />,
    },
]

function IntroSlides({ index, onIndex, onBack, onDone }: {
    index: number
    onIndex: (i: number) => void
    onBack: () => void
    onDone: () => void
}) {
    const touchX = useRef<number | null>(null)
    const last = index === SLIDE_COUNT - 1
    const next = () => (last ? onDone() : onIndex(index + 1))

    const onTouchStart = (e: React.TouchEvent) => { touchX.current = e.touches[0].clientX }
    const onTouchEnd = (e: React.TouchEvent) => {
        if (touchX.current === null) return
        const dx = e.changedTouches[0].clientX - touchX.current
        touchX.current = null
        if (dx < -50) next()
        else if (dx > 50 && index > 0) onIndex(index - 1)
    }

    const slide = SLIDES[index]

    return (
        <div className="flex-1 flex flex-col" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
            <div className="flex items-center justify-between h-10">
                <button type="button" onClick={onBack} aria-label="Back"
                    className="h-10 w-10 rounded-full flex items-center justify-center text-foreground/80 hover:bg-muted">
                    <ArrowLeft className="h-5 w-5" />
                </button>
                <button type="button" onClick={onDone}
                    className="h-9 px-4 rounded-full bg-card/70 backdrop-blur border border-border/50 text-sm font-bold text-foreground">
                    Skip
                </button>
            </div>

            <div key={index} className="flex-1 flex flex-col items-center justify-center text-center animate-slow-fade">
                <div className="h-64 w-full flex items-center justify-center">{slide.art}</div>
                <h2 className="mt-8 text-3xl font-black text-foreground tracking-tight">{slide.title}</h2>
                <p className="mt-3 text-base text-muted-foreground max-w-[320px]">{slide.body}</p>
            </div>

            <div className="flex justify-center gap-2 mb-5" aria-hidden>
                {SLIDES.map((_, i) => (
                    <span key={i} className={cn('h-2 rounded-full transition-all', i === index ? 'w-8 bg-blue-600' : 'w-2 bg-muted-foreground/40')} />
                ))}
            </div>
            <Button size="lg" className="w-full h-12 rounded-2xl text-base font-bold" onClick={next}>
                {last ? 'Get started' : 'Next'} <ArrowRight className="ml-2 h-4 w-4" />
            </Button>
        </div>
    )
}

function Chip({ label, dot, className }: { label: string; dot: string; className?: string }) {
    return (
        <span className={cn('absolute inline-flex items-center gap-1.5 rounded-full bg-card/90 border border-border/60 px-3 py-1.5 text-xs font-bold text-foreground shadow-e1', className)}>
            <span className={cn('h-3 w-3 rounded-full', dot)} /> {label}
        </span>
    )
}

function NetworksArt() {
    return (
        <div className="relative h-60 w-60">
            <div className="absolute inset-0 rounded-full border border-blue-500/30" />
            <div className="absolute inset-6 rounded-full border border-blue-500/20" />
            <div className="absolute inset-0 m-auto h-28 w-28 rounded-full bg-white overflow-hidden shadow-[0_0_60px_-10px_rgba(37,99,235,0.6)]">
                <InstantLogo />
            </div>
            <Chip label="MTN" dot="bg-yellow-400" className="left-0 top-8" />
            <Chip label="Telecel" dot="bg-red-600" className="right-0 top-24" />
            <Chip label="AT" dot="bg-blue-700" className="left-4 bottom-6" />
            <Zap className="absolute right-8 bottom-10 h-6 w-6 text-yellow-400" />
        </div>
    )
}

function WalletArt() {
    return (
        <div className="relative w-64">
            <div className="flex justify-center gap-3 mb-4">
                {[0, 1, 2].map(i => (
                    <span key={i} className={cn('h-9 w-9 rounded-full bg-yellow-400 text-yellow-900 font-black flex items-center justify-center shadow', i === 1 && 'translate-y-3')}>₵</span>
                ))}
            </div>
            <div className="rounded-3xl bg-gradient-to-br from-blue-600 to-indigo-700 p-5 text-left text-white shadow-xl">
                <div className="flex items-center justify-between text-xs opacity-80">
                    <span>Wallet balance</span><Wallet className="h-4 w-4" />
                </div>
                <div className="mt-2 text-3xl font-black">GHS 120.00</div>
                <div className="mt-4 flex gap-2">
                    <span className="rounded-full bg-white/20 px-3 py-1 text-xs font-bold">+ Top up</span>
                    <span className="rounded-full bg-white/20 px-3 py-1 text-xs font-bold">Buy data</span>
                </div>
            </div>
        </div>
    )
}

function ShopArt() {
    const bars = [30, 45, 38, 60, 72, 92]
    return (
        <div className="relative w-64 rounded-3xl bg-card/80 border border-border/60 p-5 shadow-xl">
            <div className="absolute -top-5 -left-5 h-12 w-12 rounded-2xl bg-blue-600 text-white flex items-center justify-center shadow-lg">
                <Store className="h-6 w-6" />
            </div>
            <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-muted-foreground pl-6">Shop profit</span>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500 px-2 py-0.5 text-[11px] font-bold text-white">
                    <TrendingUp className="h-3 w-3" /> growing
                </span>
            </div>
            <div className="mt-4 flex items-end gap-2 h-32">
                {bars.map((h, i) => (
                    <div key={i} style={{ height: `${h}%` }}
                        className={cn('flex-1 rounded-md', i === bars.length - 1 ? 'bg-emerald-500' : 'bg-blue-500/40')} />
                ))}
            </div>
        </div>
    )
}

/* -------------------------------------------------------------- welcome */

function WelcomeStep({ guestUrl, deliveredOrders }: { guestUrl: string; deliveredOrders: number | null }) {
    return (
        <div className="flex-1 flex flex-col animate-slow-fade">
            <div className="flex-1 flex flex-col items-center justify-center text-center">
                <LogoTile size="lg" />
                <h1 className="mt-6 text-2xl font-black text-foreground tracking-tight">
                    ARHMS <span className="text-blue-600">TECHNOLOGIES</span>
                </h1>
                <p className="mt-2 text-sm text-muted-foreground max-w-[300px]">
                    Buy data and airtime, or sign in to manage your wallet and your shop.
                </p>

                <div className="mt-8 w-full grid grid-cols-2 rounded-2xl bg-card/70 backdrop-blur border border-border/50 py-4">
                    <div>
                        <div className="text-2xl font-black text-foreground">3</div>
                        <div className="text-xs text-muted-foreground">networks</div>
                    </div>
                    <div className="border-l border-border/50">
                        <div className="text-2xl font-black text-foreground">
                            {deliveredOrders && deliveredOrders >= 1000 ? formatCount(deliveredOrders) : '24/7'}
                        </div>
                        <div className="text-xs text-muted-foreground">
                            {deliveredOrders && deliveredOrders >= 1000 ? 'orders delivered' : 'always open'}
                        </div>
                    </div>
                </div>
            </div>

            <div className="space-y-3">
                {guestUrl && (
                    <Button asChild size="lg" className="w-full h-12 rounded-2xl text-base font-bold">
                        {/* A full page load: the store lives on its own layout. */}
                        <a href={guestUrl}><ShoppingCart className="mr-2 h-4 w-4" /> Buy as guest</a>
                    </Button>
                )}
                <Button asChild size="lg" variant="outline" className="w-full h-12 rounded-2xl text-base font-bold">
                    <Link href="/auth/login"><LogIn className="mr-2 h-4 w-4" /> Sign in</Link>
                </Button>
                <p className="pt-1 text-center text-sm text-muted-foreground">
                    New to ARHMS?{' '}
                    <Link href="/auth/signup" className="font-bold text-blue-600">Create an account</Link>
                </p>
            </div>
        </div>
    )
}
