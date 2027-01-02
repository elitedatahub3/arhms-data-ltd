'use client'

/**
 * Win back: pick who has gone quiet, see the text as it will land on their
 * phone, send. Credits, refunds and sender rules are the normal campaign ones.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import Link from '@/components/intent-link'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import type { AllowedSender } from '@/components/sms/sms-compose'
import { promoState, type Promo, type PromoPageData } from '@/components/shop/promos/promo-types'
import { formatOff } from '@/components/shop/promos/promo-voucher'
import { checkMessageContent, countSegments, SMS_MESSAGE_MAX, SMS_MESSAGE_MIN } from '@/lib/sms/sms-rules'
import { smsFetch } from '@/lib/sms/sms-fetch'
import { shopUrl } from '@/lib/shop-url'
import { cn } from '@/lib/utils'

interface Window { days: number; count: number; sample: Array<{ phone: string; last_order: string }> }

const plural = (n: number, word: string) => `${n.toLocaleString()} ${word}${n === 1 ? '' : 's'}`
const local = (phone: string) => phone.replace(/^233/, '0')
const daysSince = (iso: string) => Math.floor((Date.now() - Date.parse(iso)) / 86_400_000)

export function SmsWinback({
    credits, allowedSenders, shopName, onSent, onNeedCredits, onNeedSender,
}: {
    credits: number
    allowedSenders: AllowedSender[]
    shopName: string | null
    onSent: (campaignId: string) => void
    onNeedCredits: () => void
    onNeedSender: () => void
}) {
    const [windows, setWindows] = useState<Window[] | null>(null)
    const [promoData, setPromoData] = useState<PromoPageData | null>(null)
    const [loadError, setLoadError] = useState<string | null>(null)
    const [days, setDays] = useState(30)
    const [promoId, setPromoId] = useState<string | null>(null)
    const [custom, setCustom] = useState<string | null>(null)
    const [sender, setSender] = useState((allowedSenders.find((s) => s.isDefault) ?? allowedSenders.find((s) => s.type === 'own') ?? allowedSenders[0])?.sender ?? '')
    const [confirming, setConfirming] = useState(false)
    const [sending, setSending] = useState(false)
    // Kept across a failed request, so trying again cannot text people twice.
    const [reference, setReference] = useState(() => crypto.randomUUID())

    const load = useCallback(async () => {
        setLoadError(null)
        try {
            const [res, promoRes] = await Promise.all([
                smsFetch('/api/sms/winback', { cache: 'no-store' }),
                fetch('/api/shop/promos', { cache: 'no-store' }).catch(() => null),
            ])
            const body = await res.json().catch(() => ({}))
            if (!res.ok) { setLoadError(body.error || 'Your quiet customers could not be loaded.'); return }
            setWindows(body.windows)
            // 30 days is the useful default, unless nobody is there yet.
            if (!body.windows.find((w: Window) => w.days === 30)?.count) setDays(14)
            // Codes are an extra here: without them the plain text still works.
            if (promoRes?.ok) setPromoData(await promoRes.json().catch(() => null))
        } catch {
            setLoadError('No connection. Check your internet and try again.')
        }
    }, [])
    useEffect(() => { load() }, [load])

    const promos = useMemo<Promo[]>(() => (promoData?.enabled ? promoData.promos.filter((p) => promoState(p) === 'live') : []), [promoData])
    const promo = promos.find((p) => p.id === promoId) ?? null
    const suggested = useMemo(() => {
        const link = promoData ? `${shopUrl(promoData.shop.slug)}${promo && !promo.show_on_shop ? `?promo=${promo.code}` : ''}` : ''
        const off = promo && (promo.discount_type === 'percent' ? formatOff('percent', promo.discount_value) : `GHS ${promo.discount_value}`)
        return `Hi! We miss you at ${shopName || 'our shop'}. ${promo ? `Use code ${promo.code} for ${off} off your next bundle` : 'Your next data bundle is a tap away'}${link ? `: ${link}` : '.'}`
    }, [promo, promoData, shopName])
    const message = custom ?? suggested

    const current = windows?.find((w) => w.days === days) ?? null
    const count = current?.count ?? 0
    const parts = countSegments(message).segments
    const cost = parts * count
    const short = cost > credits
    const content = checkMessageContent(message, 'business')
    const tooShort = message.trim().length < SMS_MESSAGE_MIN

    const send = async () => {
        setSending(true)
        try {
            const res = await smsFetch('/api/sms/winback', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ days, message: message.trim(), sender, reference }),
            })
            const body = await res.json().catch(() => ({}))
            if (!res.ok) {
                toast.error(body.error || 'The text could not be sent.')
                setConfirming(false)
                if (res.status === 402) onNeedCredits()
                return
            }
            toast.success(body.status === 'queued' ? `${plural(body.recipients, 'text')} on the way` : `Sent to ${plural(body.sent ?? body.recipients, 'customer')}`)
            setConfirming(false)
            setReference(crypto.randomUUID())
            onSent(body.campaignId)
        } catch {
            toast.error('Could not confirm the send. Check History before trying again.')
        } finally {
            setSending(false)
        }
    }

    if (loadError) {
        return <div className="space-y-3 rounded-lg border bg-card p-6"><p className="text-sm">{loadError}</p><Button variant="outline" onClick={load}>Try again</Button></div>
    }
    if (!windows) return <div className="space-y-4" aria-busy="true"><Skeleton className="h-28" /><Skeleton className="h-64" /></div>

    if (windows.every((w) => w.count === 0)) {
        return (
            <div className="rounded-lg border bg-card p-6 sm:p-8">
                <h2 className="text-lg font-black">Nobody to win back right now</h2>
                <p className="mt-1 max-w-md text-sm text-muted-foreground">
                    Customers show up here when they have not bought for 14 days. Anyone you texted from here in the last 14 days is left out.
                </p>
            </div>
        )
    }

    return (
        <div className="space-y-6">
            <fieldset>
                <legend className="text-lg font-black">Who has gone quiet?</legend>
                <p className="mb-3 text-sm text-muted-foreground">They bought from your shop before, but not lately.</p>
                <div className="grid grid-cols-3 gap-2 sm:gap-3">
                    {windows.map((w) => (
                        <button key={w.days} type="button" aria-pressed={days === w.days} disabled={w.count === 0} onClick={() => setDays(w.days)}
                            className={cn('rounded-md border-2 p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-50 sm:p-4',
                                days === w.days ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/30' : 'border-border bg-card')}>
                            <span className="block text-2xl font-black tabular-nums sm:text-3xl">{w.count.toLocaleString()}</span>
                            <span className="block text-xs text-muted-foreground sm:text-sm">{w.days} days or more</span>
                        </button>
                    ))}
                </div>
                {current && current.sample.length > 0 && (
                    <p className="mt-3 text-sm text-muted-foreground">
                        Like {current.sample.slice(0, 2).map((s) => `${local(s.phone)} (${daysSince(s.last_order)} days ago)`).join(' and ')}.
                    </p>
                )}
            </fieldset>

            <div className="grid gap-6 lg:grid-cols-[1fr_280px]">
                <div className="space-y-5">
                    <div className="space-y-2">
                        <Label>Add a promo code</Label>
                        {promos.length ? (
                            <div className="flex flex-wrap gap-2">
                                {[null, ...promos].map((p) => (
                                    <button key={p?.id ?? 'none'} type="button" aria-pressed={promoId === (p?.id ?? null)} onClick={() => setPromoId(p?.id ?? null)}
                                        className={cn('rounded-full border-2 px-3.5 py-1.5 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                                            promoId === (p?.id ?? null) ? 'border-emerald-600 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200' : 'border-border text-muted-foreground')}>
                                        {p ? `${p.code}, ${formatOff(p.discount_type, p.discount_value)} off` : 'No code'}
                                    </button>
                                ))}
                            </div>
                        ) : (
                            <p className="text-sm text-muted-foreground">
                                {promoData && !promoData.enabled ? 'Promo codes are not open to customers yet.' : <>You have no live code. <Link href="/dashboard/shop/promos" className="font-semibold text-foreground underline underline-offset-2">Make one</Link> to give people a reason to return.</>}
                            </p>
                        )}
                    </div>

                    <div className="space-y-2">
                        <div className="flex items-baseline justify-between">
                            <Label htmlFor="winback-message">Message</Label>
                            {custom !== null && <button type="button" onClick={() => setCustom(null)} className="text-sm font-semibold underline underline-offset-2">Use suggested text</button>}
                        </div>
                        <Textarea id="winback-message" rows={5} value={message} onChange={(e) => setCustom(e.target.value.slice(0, SMS_MESSAGE_MAX))} />
                        {promo && !message.toUpperCase().includes(promo.code) && <p className="text-sm text-amber-800 dark:text-amber-300">Your message does not mention {promo.code}.</p>}
                        {!content.ok && !tooShort && <p className="text-sm text-destructive">{content.error}</p>}
                    </div>

                    {allowedSenders.length > 1 && (
                        <div className="space-y-2">
                            <Label>Send as</Label>
                            <Select value={sender} onValueChange={setSender}>
                                <SelectTrigger><SelectValue /></SelectTrigger>
                                <SelectContent>{allowedSenders.map((s) => <SelectItem key={s.sender} value={s.sender}>{s.sender}{s.type === 'pool' ? ' (shared)' : ''}</SelectItem>)}</SelectContent>
                            </Select>
                        </div>
                    )}
                </div>

                <figure className="self-start rounded-lg bg-slate-200 p-4 dark:bg-slate-800" aria-label="How the text will look">
                    <figcaption className="mb-3 text-center text-sm font-semibold text-slate-700 dark:text-slate-300">{sender || 'Your sender ID'}</figcaption>
                    <p className="whitespace-pre-wrap break-words rounded-md rounded-bl-none bg-white px-3.5 py-2.5 text-sm text-slate-900 dark:bg-slate-950 dark:text-slate-100">{message || 'Your message'}</p>
                </figure>
            </div>

            <div className="flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm">
                    <span className="font-bold tabular-nums">{plural(cost, 'credit')}</span>
                    <span className="text-muted-foreground"> for {plural(count, 'customer')}{parts > 1 ? `, ${parts} SMS each` : ''}. You have {credits.toLocaleString()}.</span>
                </p>
                {!allowedSenders.length
                    ? <Button onClick={onNeedSender} className="h-11 font-bold">Request a sender ID</Button>
                    : short
                        ? <Button onClick={onNeedCredits} className="h-11 font-bold">Buy credits</Button>
                        : <Button onClick={() => setConfirming(true)} disabled={!count || tooShort || !content.ok} className="h-11 bg-emerald-700 font-bold text-white hover:bg-emerald-800">Review and send</Button>}
            </div>

            <Dialog open={confirming} onOpenChange={(open) => { if (!sending) setConfirming(open) }}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Text {plural(count, 'customer')}?</DialogTitle>
                        <DialogDescription>This uses {plural(cost, 'credit')}. Texts the network refuses are refunded, and you will not be able to win back the same people again for 14 days.</DialogDescription>
                    </DialogHeader>
                    <p className="whitespace-pre-wrap break-words rounded-md bg-muted p-3 text-sm">{message.trim()}</p>
                    <DialogFooter className="gap-2">
                        <Button variant="outline" onClick={() => setConfirming(false)} disabled={sending}>Edit</Button>
                        <Button onClick={send} disabled={sending} className="bg-emerald-700 text-white hover:bg-emerald-800">{sending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Send now</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    )
}
