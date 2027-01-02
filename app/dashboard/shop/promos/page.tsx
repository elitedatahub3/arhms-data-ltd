'use client'

/**
 * My Shop > Promo Codes. Shared by shop owners and sub-agents: /api/shop/promos
 * resolves the caller's own shop, and a code only ever spends its maker's profit.
 */
import { useCallback, useEffect, useState } from 'react'
import { Copy, Loader2, MessageCircle, Pause, Pencil, Play, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { PromoBuilder } from '@/components/shop/promos/promo-builder'
import { PromoVoucher, formatOff } from '@/components/shop/promos/promo-voucher'
import { promoNote, promoState, type Promo, type PromoPageData, type PromoState } from '@/components/shop/promos/promo-types'
import { shopUrl } from '@/lib/shop-url'
import { cn, formatCurrency } from '@/lib/utils'

const STATE: Record<PromoState, { label: string; dot: string }> = {
    live: { label: 'Live', dot: 'bg-emerald-500' },
    scheduled: { label: 'Not started', dot: 'bg-sky-500' },
    paused: { label: 'Paused', dot: 'bg-amber-500' },
    ended: { label: 'Ended', dot: 'bg-slate-400' },
    used_up: { label: 'Fully used', dot: 'bg-slate-400' },
}

export default function ShopPromosPage() {
    const [data, setData] = useState<PromoPageData | null>(null)
    const [error, setError] = useState<string | null>(null)
    const [builder, setBuilder] = useState<{ editing: Promo | null } | null>(null)
    const [deleting, setDeleting] = useState<Promo | null>(null)
    const [busyId, setBusyId] = useState<string | null>(null)
    const [newId, setNewId] = useState<string | null>(null)

    const load = useCallback(async () => {
        setError(null)
        try {
            const res = await fetch('/api/shop/promos', { cache: 'no-store' })
            const body = await res.json().catch(() => ({}))
            if (!res.ok) throw new Error(body.error || 'Your promo codes could not be loaded.')
            setData(body)
        } catch (e: any) {
            setError(e?.message || 'Your promo codes could not be loaded.')
        }
    }, [])
    useEffect(() => { load() }, [load])

    const act = async (promo: Promo, init: RequestInit, done: string) => {
        setBusyId(promo.id)
        try {
            const res = await fetch(`/api/shop/promos/${promo.id}`, { headers: { 'Content-Type': 'application/json' }, ...init })
            const body = await res.json().catch(() => ({}))
            if (!res.ok) { toast.error(body.error || 'That did not work. Try again.'); return }
            toast.success(done)
            await load()
        } catch {
            toast.error('No connection. Check your internet and try again.')
        } finally {
            setBusyId(null)
        }
    }

    if (error && !data) {
        return (
            <div className="mx-auto max-w-5xl space-y-4 pb-20">
                <h1 className="text-2xl font-black">Promo codes</h1>
                <p className="text-sm text-muted-foreground">{error}</p>
                <Button variant="outline" onClick={load}>Try again</Button>
            </div>
        )
    }
    if (!data) {
        return (
            <div className="mx-auto max-w-5xl space-y-6 pb-20" aria-busy="true">
                <Skeleton className="h-9 w-48" />
                <div className="grid gap-6 md:grid-cols-2"><Skeleton className="h-56" /><Skeleton className="h-56" /></div>
            </div>
        )
    }

    const { shop, promos, bundles, enabled } = data
    const link = (p: Promo) => p.show_on_shop ? shopUrl(shop.slug) : `${shopUrl(shop.slug)}?promo=${p.code}`
    const copy = async (p: Promo) => {
        try { await navigator.clipboard.writeText(link(p)); toast.success('Link copied') }
        catch { toast.error('Your browser blocked copying. Press and hold the WhatsApp button to share instead.') }
    }
    const whatsapp = (p: Promo) => `https://wa.me/?text=${encodeURIComponent(
        `Get ${formatOff(p.discount_type, p.discount_value)} off your data bundle at ${shop.name}. ${p.show_on_shop ? 'The lower price is already on' : `Use code ${p.code}`}: ${link(p)}`)}`
    // Codes customers can use now come first; each group stays newest first.
    const rank = (p: Promo) => ({ live: 0, scheduled: 1, paused: 2, used_up: 3, ended: 3 })[promoState(p)]
    const ordered = [...promos].sort((a, b) => rank(a) - rank(b))
    const total = promos.reduce((t, p) => ({ uses: t.uses + p.stats.uses, sales: t.sales + Number(p.stats.sales), discount: t.discount + Number(p.stats.discount) }), { uses: 0, sales: 0, discount: 0 })

    return (
        <div className="mx-auto max-w-5xl space-y-6 pb-20">
            <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="max-w-xl">
                    <h1 className="text-2xl font-black">Promo codes</h1>
                    <p className="mt-1 text-sm text-muted-foreground">
                        {total.uses > 0
                            ? `Your codes brought in ${total.uses} sale${total.uses === 1 ? '' : 's'} worth ${formatCurrency(total.sales)}. You gave ${formatCurrency(total.discount)} off.`
                            : 'Give customers a reason to buy today. You choose the discount and it comes out of your own profit.'}
                    </p>
                </div>
                {promos.length > 0 && <Button onClick={() => setBuilder({ editing: null })} className="h-11 gap-2 font-bold"><Plus className="h-4 w-4" /> New code</Button>}
            </div>

            {!enabled && (
                <p className="rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                    Promo codes are not open to customers yet. You can get yours ready now.
                </p>
            )}

            {!promos.length ? (
                <div className="grid items-center gap-8 rounded-lg border bg-card p-6 sm:p-10 md:grid-cols-2">
                    <PromoVoucher shopName={shop.name} brandColor={shop.brandColor} code="WELCOME5" type="percent" value={5} note="Your first code could look like this" className="md:-rotate-2" />
                    <div className="space-y-4">
                        <h2 className="text-xl font-black">Make your first code</h2>
                        <p className="text-sm text-muted-foreground">Pick a discount, see exactly what you keep on each bundle, and it shows on your normal shop link for everyone. Customers type nothing.</p>
                        {bundles.length
                            ? <Button onClick={() => setBuilder({ editing: null })} className="h-11 gap-2 font-bold"><Plus className="h-4 w-4" /> New code</Button>
                            : <p className="text-sm font-medium">Set prices for your bundles first, then come back here.</p>}
                    </div>
                </div>
            ) : (
                <ul className="grid grid-cols-1 gap-x-6 gap-y-8 md:grid-cols-2">
                    {ordered.map((p) => {
                        const state = promoState(p)
                        const busy = busyId === p.id
                        const shareable = state === 'live' || state === 'scheduled'
                        return (
                            <li key={p.id} className="min-w-0 space-y-3">
                                <PromoVoucher shopName={shop.name} brandColor={shop.brandColor} code={p.code} type={p.discount_type} value={p.discount_value} note={promoNote(p)} muted={!shareable} reveal={p.id === newId} />
                                <div className="flex items-baseline justify-between gap-3 px-1 text-sm">
                                    <span className="flex shrink-0 items-center gap-2 font-semibold"><span className={cn('h-2 w-2 rounded-full', STATE[state].dot)} />{STATE[state].label}{shareable && (p.show_on_shop ? ' on your shop' : ', private link')}</span>
                                    <span className="text-right text-muted-foreground tabular-nums">
                                        {p.stats.uses ? `${p.stats.uses}${p.max_uses ? ` of ${p.max_uses}` : ''} used, ${formatCurrency(Number(p.stats.sales))} in sales` : p.max_uses ? `0 of ${p.max_uses} used` : 'Not used yet'}
                                    </span>
                                </div>
                                <div className="flex items-center gap-1.5">
                                    {shareable ? (
                                        <>
                                            <Button asChild variant="outline" className="h-10 min-w-0 flex-1 gap-1.5 px-2">
                                                <a href={whatsapp(p)} target="_blank" rel="noopener noreferrer"><MessageCircle className="h-4 w-4 shrink-0" /> WhatsApp</a>
                                            </Button>
                                            <Button variant="outline" className="h-10 min-w-0 flex-1 gap-1.5 px-2" onClick={() => copy(p)}><Copy className="h-4 w-4 shrink-0" /> Copy link</Button>
                                            <Button variant="ghost" size="icon" className="h-10 w-8 shrink-0" aria-label={`Edit ${p.code}`} title="Edit" disabled={busy} onClick={() => setBuilder({ editing: p })}><Pencil className="h-4 w-4" /></Button>
                                        </>
                                    ) : (
                                        <>
                                            {state === 'paused' && (
                                                <Button variant="outline" className="h-10 min-w-0 flex-1 gap-1.5" disabled={busy}
                                                    onClick={() => act(p, { method: 'PATCH', body: JSON.stringify({ is_active: true }) }, `${p.code} resumed`)}>
                                                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />} Resume
                                                </Button>
                                            )}
                                            <Button variant="outline" className="h-10 min-w-0 flex-1 gap-1.5" disabled={busy} onClick={() => setBuilder({ editing: p })}><Pencil className="h-4 w-4" /> {state === 'paused' ? 'Edit' : 'Change dates or limits'}</Button>
                                        </>
                                    )}
                                    {shareable && (
                                        <Button variant="ghost" size="icon" className="h-10 w-8 shrink-0" disabled={busy} title="Pause" aria-label={`Pause ${p.code}`}
                                            onClick={() => act(p, { method: 'PATCH', body: JSON.stringify({ is_active: false }) }, `${p.code} paused`)}>
                                            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Pause className="h-4 w-4" />}
                                        </Button>
                                    )}
                                    {p.stats.uses === 0 && <Button variant="ghost" size="icon" className="h-10 w-8 shrink-0" title="Delete" aria-label={`Delete ${p.code}`} disabled={busy} onClick={() => setDeleting(p)}><Trash2 className="h-4 w-4" /></Button>}
                                </div>
                            </li>
                        )
                    })}
                </ul>
            )}

            {builder && (
                <PromoBuilder
                    shop={shop} bundles={bundles} editing={builder.editing}
                    onClose={() => setBuilder(null)}
                    onSaved={(id) => { if (!builder.editing) setNewId(id); setBuilder(null); load() }}
                />
            )}

            <Dialog open={!!deleting} onOpenChange={(open) => { if (!open) setDeleting(null) }}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Delete {deleting?.code}?</DialogTitle>
                        <DialogDescription>Links you have already shared will stop giving a discount. Nobody has used this code yet.</DialogDescription>
                    </DialogHeader>
                    <DialogFooter className="gap-2">
                        <Button variant="outline" onClick={() => setDeleting(null)}>Keep code</Button>
                        <Button variant="destructive" onClick={() => { const p = deleting!; setDeleting(null); act(p, { method: 'DELETE' }, `${p.code} deleted`) }}>Delete code</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    )
}
