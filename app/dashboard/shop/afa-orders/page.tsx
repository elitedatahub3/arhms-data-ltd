'use client'

/**
 * My Shop > AFA Orders: AFA registrations customers paid for on this storefront,
 * and where each one stands in the admin queue. Shared by shop owners and
 * sub-agents (both nav lists link here); /api/shop/afa/orders resolves the
 * caller's own shop. Read-only: an admin processes AFA by hand.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { BadgeCheck, Loader2, RefreshCw, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

type AfaStatus = 'pending' | 'processing' | 'completed' | 'cancelled'

interface AfaShopOrder {
    reference_code: string
    full_name: string
    phone: string
    region: string | null
    id_type: string
    id_masked: string
    status: string
    price: number
    profit: number
    created_at: string
    updated_at: string | null
}

interface Summary {
    orders: number
    pending: number
    processing: number
    completed: number
    cancelled: number
    sales: number
    profit: number
}

const STATUS: Record<AfaStatus, { label: string; className: string }> = {
    pending: { label: 'Awaiting review', className: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300' },
    processing: { label: 'Processing', className: 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300' },
    completed: { label: 'Completed', className: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300' },
    cancelled: { label: 'Cancelled', className: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300' },
}

const FILTERS: Array<{ key: 'all' | AfaStatus; label: string }> = [
    { key: 'all', label: 'All' },
    { key: 'pending', label: 'Awaiting review' },
    { key: 'processing', label: 'Processing' },
    { key: 'completed', label: 'Completed' },
    { key: 'cancelled', label: 'Cancelled' },
]

const ghs = (n: number) => `GH₵${Number(n || 0).toFixed(2)}`

function statusInfo(status: string) {
    return STATUS[status as AfaStatus] || { label: status, className: 'bg-slate-200 text-slate-800' }
}

export default function ShopAfaOrdersPage() {
    const [orders, setOrders] = useState<AfaShopOrder[]>([])
    const [summary, setSummary] = useState<Summary | null>(null)
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)
    const [query, setQuery] = useState('')
    const [filter, setFilter] = useState<'all' | AfaStatus>('all')

    const load = useCallback(async () => {
        setLoading(true)
        setError(null)
        try {
            const res = await fetch('/api/shop/afa/orders', { cache: 'no-store' })
            const body = await res.json().catch(() => ({}))
            if (!res.ok) throw new Error(body.error || 'Could not load AFA orders')
            setOrders(body.orders || [])
            setSummary(body.summary || null)
        } catch (e: any) {
            setError(e?.message || 'Could not load AFA orders')
        } finally {
            setLoading(false)
        }
    }, [])

    useEffect(() => { load() }, [load])

    const visible = useMemo(() => {
        const q = query.trim().toLowerCase()
        return orders.filter(o => {
            if (filter !== 'all' && o.status !== filter) return false
            if (!q) return true
            return [o.full_name, o.phone, o.reference_code].some(v => String(v || '').toLowerCase().includes(q))
        })
    }, [orders, query, filter])

    return (
        <div className="max-w-5xl mx-auto space-y-5 pb-20">
            <div>
                <h1 className="flex items-center gap-2 text-2xl font-black"><BadgeCheck className="w-6 h-6 text-emerald-500" /> AFA Orders</h1>
                <p className="text-sm text-muted-foreground">AFA registrations customers paid for on your storefront, and where each one stands.</p>
            </div>

            {summary && (
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    <Stat label="Paid registrations" value={String(summary.orders)} />
                    <Stat label="Completed" value={String(summary.completed)} hint={summary.pending + summary.processing > 0 ? `${summary.pending + summary.processing} in progress` : undefined} />
                    <Stat label="Sales" value={ghs(summary.sales)} />
                    <Stat label="Your profit" value={ghs(summary.profit)} />
                </div>
            )}

            <div className="rounded-2xl border bg-card overflow-hidden">
                <div className="flex flex-col gap-3 p-4 border-b md:flex-row md:items-center md:justify-between">
                    <div className="flex flex-wrap gap-1.5">
                        {FILTERS.map(f => (
                            <button
                                key={f.key}
                                type="button"
                                onClick={() => setFilter(f.key)}
                                className={cn(
                                    'px-3 py-1 rounded-full text-xs font-bold border transition-colors',
                                    filter === f.key ? 'bg-foreground text-background border-foreground' : 'text-muted-foreground hover:text-foreground'
                                )}
                            >
                                {f.label}
                            </button>
                        ))}
                    </div>
                    <div className="flex items-center gap-2">
                        <div className="relative flex-1 md:w-64">
                            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                            <input
                                value={query}
                                onChange={e => setQuery(e.target.value)}
                                placeholder="Name, phone or reference"
                                className="w-full h-9 pl-8 pr-3 rounded-lg border bg-background text-sm"
                            />
                        </div>
                        <Button variant="ghost" size="icon" onClick={load} disabled={loading} aria-label="Refresh">
                            <RefreshCw className={cn('w-4 h-4', loading && 'animate-spin')} />
                        </Button>
                    </div>
                </div>

                {loading && !orders.length ? (
                    <div className="p-8 flex justify-center"><Loader2 className="w-5 h-5 animate-spin" /></div>
                ) : error ? (
                    <p className="p-8 text-center text-sm text-red-600">{error}</p>
                ) : !orders.length ? (
                    <div className="p-8 text-center space-y-2">
                        <p className="text-sm text-muted-foreground">No AFA registrations from your storefront yet.</p>
                        <p className="text-xs text-muted-foreground">Set an AFA price on your Pricing page to sell it on your storefront.</p>
                    </div>
                ) : !visible.length ? (
                    <p className="p-8 text-center text-sm text-muted-foreground">No orders match.</p>
                ) : (
                    <>
                        {/* Desktop */}
                        <div className="hidden md:block overflow-x-auto">
                            <table className="w-full text-sm">
                                <thead className="text-xs text-muted-foreground bg-muted/40">
                                    <tr>
                                        <th className="text-left font-semibold px-4 py-2">Date</th>
                                        <th className="text-left font-semibold px-4 py-2">Applicant</th>
                                        <th className="text-left font-semibold px-4 py-2">Region</th>
                                        <th className="text-left font-semibold px-4 py-2">ID</th>
                                        <th className="text-right font-semibold px-4 py-2">Price</th>
                                        <th className="text-right font-semibold px-4 py-2">Profit</th>
                                        <th className="text-right font-semibold px-4 py-2">Status</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y">
                                    {visible.map(o => {
                                        const s = statusInfo(o.status)
                                        return (
                                            <tr key={o.reference_code} className="align-top">
                                                <td className="px-4 py-3 whitespace-nowrap text-xs text-muted-foreground">{new Date(o.created_at).toLocaleString()}</td>
                                                <td className="px-4 py-3">
                                                    <p className="font-bold">{o.full_name}</p>
                                                    <p className="text-xs text-muted-foreground">{o.phone}</p>
                                                    <p className="font-mono text-[10px] text-muted-foreground break-all">{o.reference_code}</p>
                                                </td>
                                                <td className="px-4 py-3 text-xs">{o.region || '—'}</td>
                                                <td className="px-4 py-3 text-xs">
                                                    <p>{o.id_type}</p>
                                                    <p className="font-mono text-muted-foreground">{o.id_masked}</p>
                                                </td>
                                                <td className="px-4 py-3 text-right font-bold">{ghs(o.price)}</td>
                                                <td className={cn('px-4 py-3 text-right', o.status === 'cancelled' ? 'text-muted-foreground line-through' : 'text-emerald-600')}>{ghs(o.profit)}</td>
                                                <td className="px-4 py-3 text-right">
                                                    <span className={cn('inline-block text-[11px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap', s.className)}>{s.label}</span>
                                                </td>
                                            </tr>
                                        )
                                    })}
                                </tbody>
                            </table>
                        </div>

                        {/* Mobile */}
                        <div className="md:hidden divide-y">
                            {visible.map(o => {
                                const s = statusInfo(o.status)
                                return (
                                    <div key={o.reference_code} className="p-4 flex items-start justify-between gap-3">
                                        <div className="min-w-0">
                                            <p className="font-bold">{o.full_name}</p>
                                            <p className="text-xs text-muted-foreground">{o.phone}{o.region ? ` · ${o.region}` : ''}</p>
                                            <p className="text-xs text-muted-foreground">{o.id_type} <span className="font-mono">{o.id_masked}</span></p>
                                            <p className="text-[11px] text-muted-foreground">{new Date(o.created_at).toLocaleString()}</p>
                                            <p className="font-mono text-[10px] text-muted-foreground break-all">{o.reference_code}</p>
                                        </div>
                                        <div className="text-right shrink-0">
                                            <p className="font-bold">{ghs(o.price)}</p>
                                            {o.status !== 'cancelled' && o.profit > 0 && <p className="text-[11px] text-emerald-600">+{ghs(o.profit)} profit</p>}
                                            <span className={cn('inline-block mt-1 text-[11px] font-bold px-2 py-0.5 rounded-full', s.className)}>{s.label}</span>
                                        </div>
                                    </div>
                                )
                            })}
                        </div>
                    </>
                )}
            </div>
        </div>
    )
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
    return (
        <div className="rounded-2xl border bg-card p-4">
            <p className="text-xs text-muted-foreground">{label}</p>
            <p className="text-lg font-black mt-1">{value}</p>
            {hint && <p className="text-[11px] text-muted-foreground mt-0.5">{hint}</p>}
        </div>
    )
}
