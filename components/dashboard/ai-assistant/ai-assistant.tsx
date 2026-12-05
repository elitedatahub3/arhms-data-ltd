'use client'

/**
 * ARHMS AI — floating launcher + chat panel (bottom sheet on phones, side panel
 * on desktop). Renders nothing unless GET /api/ai-assistant/chat says the
 * assistant is enabled for this user (admin switch ai_assistant_mode).
 */
import { Fragment, useCallback, useEffect, useRef, useState } from 'react'
import Link from '@/components/intent-link'
import * as Dialog from '@radix-ui/react-dialog'
import { ArrowUp, Clock, Loader2, Maximize2, Minimize2, SquarePen, Sparkles, X, Wifi } from 'lucide-react'
import { useAuth } from '@/contexts/auth-context'
import { cn } from '@/lib/utils'
import { ResetPanel, usePendingReset } from './reset-panel'
import { SupportButton, UsageMeter } from './header-tools'
import type { UsageSnapshot } from '@/lib/ai-assistant/helpers'

interface BundleCard {
    packageId: string
    network: string
    size: string
    price: number
    description: string | null
    href: string
}

interface ChatMessage {
    role: 'user' | 'assistant'
    content: string
    cards?: BundleCard[] | null
    pending?: boolean
}

const SUGGESTIONS = [
    'How much is in my wallet?',
    'Where is my order?',
    'What are the MTN data prices?',
    'What are my agent prices for MTN?',
    'I want to buy MTN data',
]

const NETWORK_LABEL: Record<string, string> = {
    'Special MTN Mashup': 'MTN Mashup',
    'EXPRESS MTN': 'Express MTN',
    'AT-iShare': 'AT iShare',
    'AT-BigTime': 'AT BigTime',
}

/**
 * In-app page addresses the assistant may mention (/dashboard/..., /docs).
 * Only these become links: anything else, including full URLs, stays plain text,
 * so a manipulated reply can never send a user off-site.
 */
// No lookbehind ((?<!...)): Safari before iOS 16.4 cannot parse it, and one such
// regex literal is a SyntaxError that kills this whole chunk, which the dashboard
// layout imports, so older iPhones got "Something went wrong" right after login.
// The preceding character is captured in group 1 instead and kept as plain text.
const APP_PATH_RE = /(^|[^\w.:/-])(\/(?:dashboard(?:\/[a-z0-9-]+){0,3}|docs)(?![\w/-]))/g

/** Split like String.split with one capture group: odd indexes are the paths. */
function splitAppPaths(text: string): string[] {
    const parts: string[] = []
    let last = 0
    APP_PATH_RE.lastIndex = 0
    let m: RegExpExecArray | null
    while ((m = APP_PATH_RE.exec(text)) !== null) {
        const start = m.index + m[1].length
        parts.push(text.slice(last, start), m[2])
        last = start + m[2].length
    }
    parts.push(text.slice(last))
    return parts
}

function WithAppLinks({ text, onNavigate }: { text: string; onNavigate?: () => void }) {
    const parts = splitAppPaths(text)
    return (
        <>
            {parts.map((p, i) =>
                i % 2 === 1
                    ? (
                        <Link
                            key={i}
                            href={p}
                            onClick={onNavigate}
                            {...(p === '/docs' ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                            className="font-semibold text-primary underline underline-offset-2"
                        >
                            {p}
                        </Link>
                    )
                    : <Fragment key={i}>{p}</Fragment>,
            )}
        </>
    )
}

/** **bold** and in-app page links inside a line, rendered without HTML injection. */
function Inline({ text, onNavigate }: { text: string; onNavigate?: () => void }) {
    const parts = text.split(/(\*\*[^*]+\*\*)/g)
    return (
        <>
            {parts.map((p, i) =>
                p.startsWith('**') && p.endsWith('**') && p.length > 4
                    ? <strong key={i}><WithAppLinks text={p.slice(2, -2)} onNavigate={onNavigate} /></strong>
                    : <WithAppLinks key={i} text={p} onNavigate={onNavigate} />,
            )}
        </>
    )
}

/** Minimal formatting for replies: paragraphs, bullet and numbered lists, bold, in-app links. */
function Formatted({ text, onNavigate }: { text: string; onNavigate?: () => void }) {
    const lines = text.split('\n')
    const blocks: JSX.Element[] = []
    let list: string[] = []
    const flush = () => {
        if (!list.length) return
        blocks.push(
            <ul key={`l${blocks.length}`} className="my-1 list-disc space-y-0.5 pl-5">
                {list.map((li, i) => <li key={i}><Inline text={li} onNavigate={onNavigate} /></li>)}
            </ul>,
        )
        list = []
    }
    for (const raw of lines) {
        const line = raw.trimEnd()
        const bullet = line.match(/^\s*(?:[-*•]|\d+[.)])\s+(.*)$/)
        if (bullet) {
            list.push(bullet[1])
            continue
        }
        flush()
        if (line.trim()) blocks.push(<p key={`p${blocks.length}`} className="my-1"><Inline text={line} onNavigate={onNavigate} /></p>)
    }
    flush()
    return <>{blocks}</>
}

function BundleCards({ cards, onPick }: { cards: BundleCard[]; onPick: () => void }) {
    return (
        <div className="mt-2 grid grid-cols-2 gap-2">
            {cards.map(c => (
                <Link
                    key={c.packageId}
                    href={c.href}
                    onClick={onPick}
                    className="group rounded-xl border border-border bg-background p-3 transition hover:border-primary hover:shadow-sm"
                >
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                        <Wifi className="h-3 w-3" />
                        {NETWORK_LABEL[c.network] ?? c.network}
                    </div>
                    <div className="mt-1 text-lg font-black leading-tight">{c.size}</div>
                    <div className="mt-0.5 text-sm font-semibold text-primary">GHS {c.price.toFixed(2)}</div>
                    <div className="mt-2 text-xs font-medium text-muted-foreground group-hover:text-primary">Tap to buy →</div>
                </Link>
            ))}
        </div>
    )
}

export function AiAssistant() {
    const { dbUser, isSubAgent } = useAuth()
    const [enabled, setEnabled] = useState(false)
    const [open, setOpen] = useState(false)
    const [messages, setMessages] = useState<ChatMessage[]>([])
    const [conversationId, setConversationId] = useState<string | null>(null)
    /** Questions left this month; null = no monthly limit (staff). */
    const [remaining, setRemaining] = useState<number | null>(null)
    const [monthLimit, setMonthLimit] = useState<number | null>(null)
    /** Hourly/daily limit hit: wait until resetsAt (no payment). */
    const [windowBlock, setWindowBlock] = useState<{ message: string; resetsAt: string } | null>(null)
    const [hourLeft, setHourLeft] = useState<number | null>(null)
    const [dayLeft, setDayLeft] = useState<number | null>(null)
    /** Header usage meter (null = staff, no limits) and support contact. */
    const [usage, setUsage] = useState<UsageSnapshot | null>(null)
    const [unlimited, setUnlimited] = useState(false)
    /** Full-screen chat; the choice is remembered on this device. */
    const [expanded, setExpanded] = useState(false)
    useEffect(() => {
        try {
            setExpanded(localStorage.getItem('arhms_ai_expanded') === '1')
        } catch {
            /* private mode: default size */
        }
    }, [])
    const toggleExpanded = () =>
        setExpanded(v => {
            try {
                localStorage.setItem('arhms_ai_expanded', v ? '0' : '1')
            } catch {
                /* ignore */
            }
            return !v
        })
    const [resetTerms, setResetTerms] = useState<{ price: number; questions: number } | null>(null)
    const [support, setSupport] = useState<{ whatsappNumber: string | null; whatsappLink: string | null } | null>(null)
    const [maxChars, setMaxChars] = useState(500)
    const [input, setInput] = useState('')
    const [busy, setBusy] = useState(false)
    const scrollRef = useRef<HTMLDivElement>(null)
    const abortRef = useRef<AbortController | null>(null)

    const loadStatus = useCallback(async () => {
        try {
            const res = await fetch('/api/ai-assistant/chat', { cache: 'no-store' })
            if (!res.ok) return setEnabled(false)
            const data = await res.json()
            setEnabled(data.enabled === true)
            if (!data.enabled) return
            setRemaining(data.remaining ?? null)
            setMonthLimit(data.limit ?? null)
            setHourLeft(data.hourLeft ?? null)
            setDayLeft(data.dayLeft ?? null)
            setUsage(data.usage ?? null)
            setUnlimited(data.unlimited === true)
            setResetTerms(data.reset ?? null)
            setSupport(data.support ?? null)
            setWindowBlock(data.windowBlock ? { message: data.windowBlock.message, resetsAt: data.windowBlock.resetsAt } : null)
            if (data.maxChars) setMaxChars(data.maxChars)
            setConversationId(data.conversationId ?? null)
            setMessages((data.messages || []).map((m: any) => ({ role: m.role, content: m.content, cards: m.cards })))
        } catch {
            setEnabled(false)
        }
    }, [])

    useEffect(() => {
        if (!dbUser?.id || isSubAgent) {
            setEnabled(false)
            return
        }
        loadStatus()
    }, [dbUser?.id, isSubAgent, loadStatus])

    useEffect(() => {
        const el = scrollRef.current
        if (el) el.scrollTop = el.scrollHeight
    }, [messages, open])

    useEffect(() => () => abortRef.current?.abort(), [])

    // A paid reset (wallet now, or MoMo top-up finishing later) refills the allowance.
    const onReset = useCallback((added: number) => {
        setRemaining(r => (r ?? 0) + added)
        setMonthLimit(l => (l ?? 0) + added)
        setUsage(u => u && { ...u, month: { ...u.month, limit: u.month.limit + added } })
    }, [])
    usePendingReset('dashboard', enabled && remaining === 0, onReset)

    // Hourly/daily block lifts by itself at resetsAt: re-check then (no cron, no payment).
    useEffect(() => {
        if (!windowBlock) return
        const wait = new Date(windowBlock.resetsAt).getTime() - Date.now() + 2000
        const id = setTimeout(() => { setWindowBlock(null); loadStatus() }, Math.max(wait, 2000))
        return () => clearTimeout(id)
    }, [windowBlock, loadStatus])

    /** New chat: clears the conversation on screen and starts a fresh one (the AI forgets the old one). */
    const newChat = () => {
        abortRef.current?.abort()
        setBusy(false)
        setMessages([])
        setInput('')
        setConversationId(null)
    }

    const patchLast = (fn: (m: ChatMessage) => ChatMessage) =>
        setMessages(prev => {
            if (!prev.length) return prev
            const next = prev.slice()
            next[next.length - 1] = fn(next[next.length - 1])
            return next
        })

    const send = async (text: string) => {
        const message = text.trim()
        if (!message || busy) return
        setInput('')
        setBusy(true)
        setMessages(prev => [...prev, { role: 'user', content: message }, { role: 'assistant', content: '', pending: true }])

        const controller = new AbortController()
        abortRef.current = controller

        try {
            const res = await fetch('/api/ai-assistant/chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ message, conversationId }),
                signal: controller.signal,
            })

            if (!res.ok || !res.body) {
                const data = await res.json().catch(() => ({}))
                if (res.status === 403) setEnabled(false)
                // Hour/day limit: wait until resetsAt. Monthly cap: empties the counter (reset panel).
                // 'too_fast' is a one-minute pause and changes nothing.
                if (res.status === 429 && (data.code === 'hour_limit' || data.code === 'day_limit')) {
                    setWindowBlock({ message: data.error, resetsAt: data.resetsAt })
                    // Show the blocked window as full on the meter.
                    setUsage(u => {
                        if (!u) return u
                        const w = data.code === 'day_limit' ? 'day' : 'hour'
                        return { ...u, [w]: { ...u[w], used: Math.max(u[w].used, u[w].limit) } }
                    })
                } else if (res.status === 429 && data.code === 'monthly_limit') {
                    setRemaining(0)
                }
                patchLast(m => ({ ...m, pending: false, content: data.error || 'Something went wrong. Please try again.' }))
                return
            }

            const reader = res.body.getReader()
            const decoder = new TextDecoder()
            let buffer = ''
            for (;;) {
                const { value, done } = await reader.read()
                if (done) break
                buffer += decoder.decode(value, { stream: true })
                let nl: number
                while ((nl = buffer.indexOf('\n')) >= 0) {
                    const line = buffer.slice(0, nl).trim()
                    buffer = buffer.slice(nl + 1)
                    if (!line) continue
                    let ev: any
                    try { ev = JSON.parse(line) } catch { continue }
                    if (ev.type === 'meta') setConversationId(ev.conversationId)
                    else if (ev.type === 'text') patchLast(m => ({ ...m, pending: false, content: m.content + ev.text }))
                    else if (ev.type === 'cards') patchLast(m => ({ ...m, pending: false, cards: [...(m.cards || []), ...ev.cards] }))
                    else if (ev.type === 'done') {
                        setRemaining(ev.remaining)
                        setHourLeft(ev.hourLeft ?? null)
                        setDayLeft(ev.dayLeft ?? null)
                        // One more question used in every window.
                        setUsage(u => u && {
                            hour: { ...u.hour, used: u.hour.used + 1 },
                            day: { ...u.day, used: u.day.used + 1 },
                            month: { ...u.month, used: u.month.used + 1 },
                        })
                    }
                }
            }
        } catch (err: any) {
            if (err?.name !== 'AbortError') {
                patchLast(m => ({ ...m, content: m.content || 'Connection lost. Please try again.' }))
            }
        } finally {
            patchLast(m => ({ ...m, pending: false }))
            setBusy(false)
        }
    }

    if (!enabled) return null

    const firstName = dbUser?.first_name?.trim()
    const outOfMessages = remaining === 0
    // Full screen on a big display: keep the conversation in a readable centred column (max 48rem).
    const centered = 'md:px-[max(1rem,calc((100%-48rem)/2))]'
    // Show whichever limit is closest: this hour, today, or this month (null = staff, no counter).
    const leftLabel = (() => {
        const options: [number | null, string][] = [[hourLeft, 'left this hour'], [dayLeft, 'left today'], [remaining, 'left this month']]
        const known = options.filter(([n]) => n !== null) as [number, string][]
        if (!known.length) return null
        const [n, label] = known.reduce((a, b) => (b[0] < a[0] ? b : a))
        return `${n} ${label}`
    })()

    return (
        <Dialog.Root open={open} onOpenChange={setOpen}>
            <Dialog.Trigger asChild>
                {/*
                  "Ask ARHMS" pill: a glowing orange -> pink -> violet gradient ring (showing
                  through 2px of padding) around a solid inner pill. Motion: .ask-arhms in globals.css.
                  Light mode: white pill, dark text, violet sparkle. Dark mode: near-black pill,
                  white text and sparkle.
                */}
                <button
                    type="button"
                    aria-label="Ask ARHMS"
                    className={cn(
                        // z-30: under the bottom nav's pop-up menu (z-40), which can open over this spot.
                        'ask-arhms fixed z-30 rounded-full transition hover:scale-105 active:scale-95',
                        'right-4 bottom-[calc(7rem+env(safe-area-inset-bottom))]',
                        'md:right-6 md:bottom-6',
                    )}
                >
                    <span className="ask-arhms-flip relative block rounded-full bg-gradient-to-r from-orange-400 via-pink-500 to-violet-600 p-[2px] shadow-[0_0_14px_rgba(236,72,153,0.35)] dark:shadow-[0_0_18px_rgba(168,85,247,0.45)]">
                        <span aria-hidden className="ask-arhms-ring" />
                        <span className="relative flex items-center gap-2 overflow-hidden rounded-full bg-white px-4 py-2.5 text-sm font-semibold text-gray-900 dark:bg-zinc-950 dark:text-white">
                            <span aria-hidden className="ask-arhms-sheen" />
                            <Sparkles className="ask-arhms-spark h-4 w-4 text-violet-600 dark:text-white" />
                            Ask ARHMS
                        </span>
                    </span>
                </button>
            </Dialog.Trigger>

            <Dialog.Portal>
                <Dialog.Overlay className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0" />
                <Dialog.Content
                    aria-describedby={undefined}
                    className={cn(
                        'fixed z-50 flex flex-col bg-background shadow-2xl outline-none transition-[height,width,border-radius] duration-200',
                        'data-[state=open]:animate-in data-[state=closed]:animate-out',
                        expanded
                            // Full screen on every device.
                            ? 'inset-0 h-[100dvh] w-full rounded-none data-[state=open]:fade-in-0 data-[state=closed]:fade-out-0'
                            : cn(
                                'inset-x-0 bottom-0 h-[92dvh] rounded-t-3xl data-[state=open]:slide-in-from-bottom data-[state=closed]:slide-out-to-bottom',
                                'md:inset-y-0 md:left-auto md:right-0 md:h-full md:w-[420px] md:rounded-none md:border-l md:data-[state=open]:slide-in-from-right md:data-[state=closed]:slide-out-to-right',
                            ),
                    )}
                >
                    {!expanded && <div className="mx-auto mt-2 h-1.5 w-10 rounded-full bg-muted md:hidden" />}

                    {/* Header */}
                    <div className="flex items-center gap-2 border-b border-border px-3 py-3 sm:gap-3 sm:px-4">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-primary to-violet-600 text-white">
                            <Sparkles className="h-5 w-5" />
                        </div>
                        <div className="min-w-0 flex-1">
                            <Dialog.Title className="truncate text-base font-bold leading-tight">ARHMS AI</Dialog.Title>
                            <p className="truncate text-xs text-muted-foreground">AI assistant</p>
                        </div>
                        {/* Usage meter: tap for hour/day/month limits and how to buy more. Staff see it too (not limited). */}
                        {usage && <UsageMeter usage={usage} reset={resetTerms} unlimited={unlimited} />}
                        {/* Talk to support directly, without asking the AI. */}
                        {/* Expand to full screen / shrink back (remembered on this device). */}
                        <button
                            type="button"
                            onClick={toggleExpanded}
                            aria-label={expanded ? 'Shrink chat' : 'Expand chat to full screen'}
                            title={expanded ? 'Shrink' : 'Full screen'}
                            className="rounded-full p-2 text-muted-foreground hover:bg-muted hover:text-foreground"
                        >
                            {expanded ? <Minimize2 className="h-5 w-5" /> : <Maximize2 className="h-5 w-5" />}
                        </button>
                        <SupportButton support={support} onNavigate={() => setOpen(false)} />
                        {/* New chat: clears this conversation and starts fresh. */}
                        <button type="button" onClick={newChat} aria-label="New chat" title="New chat (clears this conversation)" className="rounded-full p-2 text-muted-foreground hover:bg-muted hover:text-foreground">
                            <SquarePen className="h-5 w-5" />
                        </button>
                        <Dialog.Close aria-label="Close" className="rounded-full p-2 text-muted-foreground hover:bg-muted hover:text-foreground">
                            <X className="h-5 w-5" />
                        </Dialog.Close>
                    </div>

                    {/* Messages */}
                    <div ref={scrollRef} className={cn("flex-1 overflow-y-auto px-4 py-4", expanded && centered)}>
                        {messages.length === 0 ? (
                            <div className="flex flex-col items-center pt-4 text-center">
                                <div className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-primary/40 text-primary">
                                    <Sparkles className="h-7 w-7" />
                                </div>
                                <h2 className="mt-4 bg-gradient-to-r from-primary to-violet-600 bg-clip-text text-xl font-bold text-transparent">
                                    Hi{firstName ? ` ${firstName}` : ''}, I am ARHMS AI
                                </h2>
                                <p className="mt-1 text-sm text-muted-foreground">Ask me anything about ARHMS.</p>
                                <div className="mt-6 w-full space-y-2">
                                    {SUGGESTIONS.map(s => (
                                        <button
                                            key={s}
                                            type="button"
                                            disabled={busy || outOfMessages || !!windowBlock}
                                            onClick={() => send(s)}
                                            className="w-full rounded-2xl border border-border bg-muted/40 px-4 py-3 text-left text-sm font-medium transition hover:border-primary/50 hover:bg-muted disabled:opacity-50"
                                        >
                                            {s}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        ) : (
                            <div className="space-y-3">
                                {messages.map((m, i) => (
                                    <div key={i} className={cn('flex', m.role === 'user' ? 'justify-end' : 'justify-start')}>
                                        <div
                                            className={cn(
                                                'max-w-[85%] rounded-2xl px-3.5 py-2 text-sm',
                                                m.role === 'user'
                                                    ? 'rounded-br-md bg-primary text-primary-foreground'
                                                    : 'rounded-bl-md bg-muted text-foreground',
                                            )}
                                        >
                                            {m.pending && !m.content ? (
                                                <span className="flex items-center gap-2 py-1 text-muted-foreground">
                                                    <Loader2 className="h-4 w-4 animate-spin" /> Thinking…
                                                </span>
                                            ) : m.role === 'user' ? (
                                                <p className="whitespace-pre-wrap break-words">{m.content}</p>
                                            ) : (
                                                <div className="break-words"><Formatted text={m.content} onNavigate={() => setOpen(false)} /></div>
                                            )}
                                            {m.cards?.length ? <BundleCards cards={m.cards} onPick={() => setOpen(false)} /> : null}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>

                    {/* Hourly/daily limit: just wait (it lifts by itself at resetsAt). */}
                    {windowBlock && (
                        <div className={cn("border-t border-border px-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3", expanded && centered)}>
                            <div className="flex gap-2.5 rounded-2xl border border-amber-300/60 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                                <Clock className="mt-0.5 h-5 w-5 shrink-0" />
                                <p>{windowBlock.message}</p>
                            </div>
                        </div>
                    )}

                    {/* Monthly allowance used up: pay the reset instead of typing. */}
                    {!windowBlock && outOfMessages && (
                        <div className={cn("border-t border-border px-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3", expanded && centered)}>
                            <ResetPanel
                                scope="dashboard"
                                usedLabel={`You've used your ${monthLimit ?? ''} questions this month.`.replace('  ', ' ')}
                                onReset={onReset}
                                onNavigate={() => setOpen(false)}
                            />
                        </div>
                    )}

                    {/* Input */}
                    {!windowBlock && !outOfMessages && <form
                        onSubmit={e => { e.preventDefault(); send(input) }}
                        className={cn("border-t border-border px-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3", expanded && centered)}
                    >
                        <div className="flex items-center gap-2 rounded-full border border-border bg-muted/40 py-1.5 pl-4 pr-1.5 focus-within:border-primary">
                            <input
                                value={input}
                                onChange={e => setInput(e.target.value.slice(0, maxChars))}
                                placeholder="Ask ARHMS AI anything…"
                                disabled={outOfMessages}
                                className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground md:text-sm"
                            />
                            <button
                                type="submit"
                                aria-label="Send"
                                disabled={busy || outOfMessages || !input.trim()}
                                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground transition disabled:opacity-40"
                            >
                                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowUp className="h-4 w-4" />}
                            </button>
                        </div>
                        <p className="mt-1.5 text-center text-[11px] text-muted-foreground">
                            ARHMS AI can make mistakes. Purchases always ask you to confirm.
                            {leftLabel && ` · ${leftLabel}`}
                        </p>
                    </form>}
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    )
}
