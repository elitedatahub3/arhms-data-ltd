'use client'

/**
 * Create or edit a promo code. The voucher at the top is the code as it will
 * look, and the table under the amount answers the question an owner really has:
 * "what do I keep?"
 */
import { useMemo, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { cn, formatCurrency } from '@/lib/utils'
import { computePromoDiscount, normalisePromoCode, PROMO_CODE_PATTERN, type PromoDiscountType } from '@/lib/shop-promo-rules'
import { PromoVoucher } from './promo-voucher'
import { promoInstant, promoNote, promoPicked, type Promo, type PromoBundle, type PromoShopInfo } from './promo-types'

const QUICK: Record<PromoDiscountType, number[]> = { percent: [5, 10, 15, 20], fixed: [0.5, 1, 2, 5] }
const num = (s: string) => (s.trim() === '' ? NaN : Number(s))

export function PromoBuilder({
    shop, bundles, editing, onClose, onSaved,
}: {
    shop: PromoShopInfo
    bundles: PromoBundle[]
    /** The code being changed, or null to make a new one. */
    editing: Promo | null
    onClose: () => void
    onSaved: (id: string) => void
}) {
    const [code, setCode] = useState(editing?.code ?? '')
    const [type, setType] = useState<PromoDiscountType>(editing?.discount_type ?? 'percent')
    const [value, setValue] = useState(editing ? String(editing.discount_value) : '5')
    const [maxOff, setMaxOff] = useState(editing?.max_discount != null ? String(editing.max_discount) : '')
    const [starts, setStarts] = useState(() => promoPicked(editing?.starts_at))
    const [ends, setEnds] = useState(() => promoPicked(editing?.ends_at))
    const [maxUses, setMaxUses] = useState(editing?.max_uses != null ? String(editing.max_uses) : '')
    const [oncePer, setOncePer] = useState(editing ? editing.per_customer_limit != null : true)
    const [allBundles, setAllBundles] = useState(!editing?.package_ids)
    const [picked, setPicked] = useState<Set<string>>(new Set(editing?.package_ids ?? []))
    const [onShop, setOnShop] = useState(editing ? editing.show_on_shop : true)
    const [saving, setSaving] = useState(false)
    const [error, setError] = useState<string | null>(null)

    const amount = num(value)
    const cleanCode = normalisePromoCode(code)
    const payload = {
        code: cleanCode,
        discount_type: type,
        discount_value: amount,
        max_discount: type === 'percent' && maxOff.trim() ? num(maxOff) : null,
        starts_at: promoInstant(starts.date, starts.time, 'start'),
        ends_at: promoInstant(ends.date, ends.time, 'end'),
        max_uses: maxUses.trim() ? num(maxUses) : null,
        per_customer_limit: oncePer ? editing?.per_customer_limit ?? 1 : null,
        package_ids: allBundles ? null : [...picked],
        show_on_shop: onShop,
    }

    const covered = useMemo(() => bundles.filter((b) => allBundles || picked.has(b.id)), [bundles, allBundles, picked])
    const results = useMemo(
        () => covered.map((b) => ({
            bundle: b,
            ...computePromoDiscount({ type, value: amount || 0, maxDiscount: type === 'percent' && maxOff.trim() ? num(maxOff) : null }, b.price, b.profit),
        })),
        [covered, type, amount, maxOff]
    )
    // Cheapest, middle and dearest: enough to see the shape without a long table.
    const samples = results.length <= 3 ? results : [0, Math.floor(results.length / 2), results.length - 1]
        .map((i) => [...results].sort((a, b) => a.bundle.price - b.bundle.price)[i])
    const cappedCount = results.filter((r) => r.capped).length
    const deadCount = results.filter((r) => r.discount <= 0).length

    const networks = useMemo(() => {
        const map = new Map<string, PromoBundle[]>()
        for (const b of bundles) map.set(b.network, [...(map.get(b.network) || []), b])
        return [...map.entries()]
    }, [bundles])

    const toggle = (ids: string[], on: boolean) => setPicked((prev) => {
        const next = new Set(prev)
        for (const id of ids) { if (on) next.add(id); else next.delete(id) }
        return next
    })

    const save = async () => {
        if (!editing && !PROMO_CODE_PATTERN.test(cleanCode)) { setError('Use 3 to 15 letters and numbers for the code, for example XMAS5'); return }
        if (!(amount > 0)) { setError('Enter a discount above zero'); return }
        if (!allBundles && !picked.size) { setError('Choose at least one bundle, or use all bundles'); return }
        if (payload.starts_at && payload.ends_at && payload.ends_at <= payload.starts_at) { setError('The end must be after the start'); return }
        setSaving(true)
        setError(null)
        try {
            const res = await fetch(editing ? `/api/shop/promos/${editing.id}` : '/api/shop/promos', {
                method: editing ? 'PATCH' : 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            })
            const data = await res.json().catch(() => ({}))
            if (!res.ok) { setError(data.error || 'The code could not be saved. Try again.'); return }
            toast.success(editing ? 'Changes saved' : `${cleanCode} created`)
            onSaved(editing?.id ?? data.id)
        } catch {
            setError('No connection. Check your internet and try again.')
        } finally {
            setSaving(false)
        }
    }

    return (
        <Dialog open onOpenChange={(open) => { if (!open && !saving) onClose() }}>
            <DialogContent className="max-w-xl gap-6 p-5 sm:p-6">
                <DialogHeader className="pr-8 text-left">
                    <DialogTitle>{editing ? `Edit ${editing.code}` : 'New promo code'}</DialogTitle>
                    <DialogDescription>The discount comes out of your own profit.</DialogDescription>
                </DialogHeader>

                <PromoVoucher shopName={shop.name} brandColor={shop.brandColor} code={cleanCode} type={type} value={amount || 0} note={promoNote(payload)} />

                {!editing && (
                    <div className="space-y-2">
                        <Label htmlFor="promo-code">Code</Label>
                        <Input
                            id="promo-code" value={code} maxLength={18} autoCapitalize="characters" autoComplete="off" spellCheck={false}
                            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 15))}
                            placeholder="XMAS5" className="h-12 text-lg font-bold"
                        />
                        <p className="text-xs text-muted-foreground">Short and easy to say out loud. You cannot change it later.</p>
                    </div>
                )}

                <fieldset className="space-y-3">
                    <legend className="text-sm font-medium">Discount</legend>
                    <div className="flex gap-2">
                        <div className="flex shrink-0 rounded-md border p-1" role="group" aria-label="Discount type">
                            {([['percent', '%'], ['fixed', 'GH₵']] as const).map(([id, label]) => (
                                <button
                                    key={id} type="button" aria-pressed={type === id} aria-label={id === 'percent' ? 'Percentage off' : 'Amount off in cedis'}
                                    onClick={() => { if (type !== id) { setType(id); setValue(String(QUICK[id][0])) } }}
                                    className={cn('min-w-12 rounded-sm px-3 py-2 text-sm font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', type === id ? 'bg-primary text-primary-foreground' : 'text-muted-foreground')}
                                >
                                    {label}
                                </button>
                            ))}
                        </div>
                        <Input inputMode="decimal" aria-label="Discount amount" value={value} onChange={(e) => setValue(e.target.value.replace(/[^\d.]/g, ''))} className="h-auto text-lg font-bold" />
                    </div>
                    <div className="flex flex-wrap gap-2">
                        {QUICK[type].map((q) => (
                            <button key={q} type="button" onClick={() => setValue(String(q))}
                                className={cn('rounded-full border px-3.5 py-1.5 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', amount === q ? 'border-primary bg-accent text-accent-foreground' : 'text-muted-foreground')}>
                                {type === 'percent' ? `${q}%` : `GH₵${q}`}
                            </button>
                        ))}
                    </div>
                    {type === 'percent' && (
                        <div className="flex items-center justify-between gap-3">
                            <Label htmlFor="promo-max" className="font-normal text-muted-foreground">Most to give off one order (GH₵)</Label>
                            <Input id="promo-max" inputMode="decimal" placeholder="No limit" value={maxOff} onChange={(e) => setMaxOff(e.target.value.replace(/[^\d.]/g, ''))} className="w-28" />
                        </div>
                    )}
                </fieldset>

                {samples.length > 0 && (
                    <div className="rounded-md bg-muted/60 p-4">
                        <table className="w-full text-sm">
                            <caption className="pb-2 text-left font-semibold">What you keep</caption>
                            <thead className="text-xs text-muted-foreground">
                                <tr>
                                    <th className="pb-1 text-left font-medium">Bundle</th>
                                    <th className="pb-1 text-right font-medium">Customer pays</th>
                                    <th className="pb-1 text-right font-medium">Your profit</th>
                                </tr>
                            </thead>
                            <tbody className="tabular-nums">
                                {samples.map((r) => (
                                    <tr key={r.bundle.id}>
                                        <td className="py-1.5 pr-2">{r.bundle.network} {r.bundle.size}</td>
                                        <td className="py-1.5 text-right">
                                            {r.discount > 0 && <s className="mr-1.5 text-muted-foreground">{r.bundle.price.toFixed(2)}</s>}
                                            <span className="font-semibold">{r.netPrice.toFixed(2)}</span>
                                        </td>
                                        <td className="py-1.5 text-right">
                                            <s className="mr-1.5 text-muted-foreground">{r.bundle.profit.toFixed(2)}</s>
                                            <span className="font-semibold text-emerald-700 dark:text-emerald-400">{Math.max(0, r.bundle.profit - r.discount).toFixed(2)}</span>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                        {(cappedCount > 0 || deadCount > 0) && (
                            <p className="mt-2 border-t pt-2 text-xs text-amber-800 dark:text-amber-300">
                                {cappedCount > 0 && `On ${cappedCount} bundle${cappedCount === 1 ? '' : 's'} your profit is smaller than this discount, so customers get less off and you keep 1 pesewa. `}
                                {deadCount > 0 && `The code will not work on ${deadCount} bundle${deadCount === 1 ? '' : 's'} with almost no profit.`}
                            </p>
                        )}
                    </div>
                )}

                <div className="space-y-4">
                    <div className="flex items-center justify-between gap-3">
                        <div><Label htmlFor="promo-shop">Show on my shop</Label>
                            <p className="text-xs text-muted-foreground">{onShop ? 'Everyone who opens your normal shop link gets the lower price. They type nothing.' : 'Private. Only people you give the code or its link to can use it.'}</p></div>
                        <Switch id="promo-shop" checked={onShop} onCheckedChange={setOnShop} />
                    </div>
                    <div className="flex flex-wrap items-center gap-2" role="group" aria-labelledby="promo-quick">
                        <span id="promo-quick" className="w-full text-sm font-medium">How long should it run?</span>
                        {([['2 hours', 2], ['Today only', 0], ['7 days', 168]] as const).map(([label, hours]) => (
                            <button key={label} type="button"
                                onClick={() => {
                                    const end = promoPicked(new Date(Date.now() + hours * 3_600_000).toISOString())
                                    setStarts({ date: '', time: '' })
                                    setEnds(hours === 2 ? end : { date: end.date, time: '23:59' })
                                }}
                                className="rounded-full border px-3.5 py-1.5 text-sm font-semibold text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                                {label}
                            </button>
                        ))}
                    </div>
                    {([['Starts', starts, setStarts], ['Ends', ends, setEnds]] as const).map(([label, at, setAt]) => (
                        <fieldset key={label} className="space-y-2">
                            <legend className="text-sm font-medium">{label}</legend>
                            <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,8.5rem)] gap-2">
                                <Input type="date" aria-label={`${label} on date`} value={at.date} onChange={(e) => setAt(e.target.value ? { ...at, date: e.target.value } : { date: '', time: '' })} className="px-3 dark:[color-scheme:dark]" />
                                <Input type="time" aria-label={`${label} at time`} value={at.time} disabled={!at.date} onChange={(e) => setAt({ ...at, time: e.target.value })} className="px-3 dark:[color-scheme:dark]" />
                            </div>
                        </fieldset>
                    ))}
                    <p className="text-xs text-muted-foreground">Ghana time. Leave both empty to start now and run until you pause it. Without a time, the whole day counts.</p>
                    <div className="flex items-center justify-between gap-3">
                        <Label htmlFor="promo-uses">Total uses</Label>
                        <Input id="promo-uses" inputMode="numeric" placeholder="No limit" value={maxUses} onChange={(e) => setMaxUses(e.target.value.replace(/\D/g, ''))} className="w-28" />
                    </div>
                    <div className="flex items-center justify-between gap-3">
                        <div><Label htmlFor="promo-once">Limit each customer</Label>
                            <p className="text-xs text-muted-foreground">{editing?.per_customer_limit && editing.per_customer_limit > 1 ? `${editing.per_customer_limit} times` : 'Once'} per Mobile Money number</p></div>
                        <Switch id="promo-once" checked={oncePer} onCheckedChange={setOncePer} />
                    </div>
                    <div className="flex items-center justify-between gap-3">
                        <div><Label htmlFor="promo-all">Use on all bundles</Label>
                            <p className="text-xs text-muted-foreground">Turn off to choose which ones</p></div>
                        <Switch id="promo-all" checked={allBundles} onCheckedChange={setAllBundles} />
                    </div>
                    {!allBundles && networks.map(([network, list]) => {
                        const ids = list.map((b) => b.id)
                        const every = ids.every((id) => picked.has(id))
                        return (
                            <div key={network} className="space-y-2">
                                <div className="flex items-center justify-between text-sm">
                                    <span className="font-semibold">{network}</span>
                                    <button type="button" className="font-medium text-primary underline-offset-2 hover:underline" onClick={() => toggle(ids, !every)}>{every ? 'Clear' : 'Choose all'}</button>
                                </div>
                                <div className="flex flex-wrap gap-2">
                                    {list.map((b) => (
                                        <button key={b.id} type="button" aria-pressed={picked.has(b.id)} onClick={() => toggle([b.id], !picked.has(b.id))} title={formatCurrency(b.price)}
                                            className={cn('rounded-full border px-3 py-1.5 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', picked.has(b.id) ? 'border-primary bg-accent text-accent-foreground' : 'text-muted-foreground')}>
                                            {b.size}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )
                    })}
                </div>

                <div className="sticky -bottom-5 -mx-5 -mb-5 space-y-3 border-t bg-background px-5 py-4 sm:-bottom-6 sm:-mx-6 sm:-mb-6 sm:px-6">
                    {error && <p role="alert" className="text-sm font-medium text-destructive">{error}</p>}
                    <Button onClick={save} disabled={saving} className="h-12 w-full text-base font-bold">
                        {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                        {editing ? 'Save changes' : 'Create code'}
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
    )
}
