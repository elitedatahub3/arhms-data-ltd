'use client'

/**
 * "Have a promo code?" in the storefront's data checkout. Mount it with
 * key={pkg.id}: a code is priced per bundle, so a new bundle is a new check.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { Loader2, TicketPercent, X } from 'lucide-react'
import { formatCurrency } from '@/lib/utils'
import { normalisePromoCode } from '@/lib/shop-promo-rules'

export interface AppliedPromo { packageId: string; code: string; discount: number; netPrice: number }

export function StorefrontPromo({
    shopSlug, packageId, code, onCodeChange, applied, onApplied, rejected, disabled,
}: {
    shopSlug: string
    packageId: string
    /** Kept by the page, so it survives closing the sheet or changing bundle. */
    code: string
    onCodeChange: (code: string) => void
    applied: AppliedPromo | null
    onApplied: (promo: AppliedPromo | null) => void
    /** Why checkout refused the code, if it did. */
    rejected: string | null
    disabled: boolean
}) {
    const [open, setOpen] = useState(!!code)
    const [checking, setChecking] = useState(false)
    const [error, setError] = useState<string | null>(rejected)
    const latest = useRef(0)

    const check = useCallback(async (raw: string) => {
        const clean = normalisePromoCode(raw)
        if (!clean) { setError('Enter a code first.'); return }
        const run = ++latest.current
        setChecking(true)
        setError(null)
        try {
            const res = await fetch('/api/shop/promos/check', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ shopSlug, packageId, code: clean }),
            })
            const data = await res.json().catch(() => ({}))
            if (run !== latest.current) return
            if (data.ok) onApplied({ packageId, code: data.code, discount: data.discount, netPrice: data.netPrice })
            else setError(res.status === 429 ? 'Too many tries. Wait a minute, then try again.' : data.error || 'The code could not be checked. Try again.')
        } catch {
            if (run === latest.current) setError('No connection. Check your internet and try again.')
        } finally {
            if (run === latest.current) setChecking(false)
        }
    }, [shopSlug, packageId, onApplied])

    // A code from a shared link, or one used on the last bundle, applies itself.
    useEffect(() => {
        if (code && !applied && !rejected) check(code)
        return () => { latest.current++ }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])
    useEffect(() => { if (rejected) { setOpen(true); setError(rejected) } }, [rejected])

    if (applied) {
        return (
            <div className="flex items-center justify-between gap-3 rounded-sm border-2 border-dashed border-emerald-500 bg-emerald-50 px-4 py-3 dark:bg-emerald-950/30" role="status">
                <div className="flex min-w-0 items-center gap-3">
                    <TicketPercent className="h-5 w-5 shrink-0 text-emerald-700 dark:text-emerald-400" />
                    <p className="truncate text-sm font-bold text-emerald-900 dark:text-emerald-200">{applied.code} takes {formatCurrency(applied.discount)} off</p>
                </div>
                <button type="button" disabled={disabled} aria-label="Remove promo code" onClick={() => { onApplied(null); onCodeChange(''); setOpen(false) }}
                    className="-m-2 shrink-0 rounded-full p-2 text-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 disabled:opacity-50 dark:text-emerald-300">
                    <X className="h-4 w-4" />
                </button>
            </div>
        )
    }
    if (!open) {
        return (
            <button type="button" disabled={disabled} onClick={() => setOpen(true)}
                className="flex items-center gap-2 rounded-sm text-sm font-bold text-gray-700 underline decoration-dashed underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-color)] disabled:opacity-50 dark:text-gray-200">
                <TicketPercent className="h-4 w-4" /> Have a promo code?
            </button>
        )
    }
    return (
        <div className="space-y-2">
            <label htmlFor="storefront-promo" className="text-sm font-black text-gray-900 dark:text-gray-100">Promo code</label>
            <div className="flex gap-2">
                <input
                    id="storefront-promo" value={code} disabled={disabled} autoCapitalize="characters" autoComplete="off" spellCheck={false}
                    onChange={(e) => { onCodeChange(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 15)); setError(null) }}
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); check(code) } }}
                    aria-invalid={!!error} aria-describedby={error ? 'storefront-promo-error' : undefined}
                    className="w-full min-w-0 rounded-sm border border-gray-200 bg-white px-4 py-3.5 text-base font-bold outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-color)] dark:border-gray-700 dark:bg-gray-800"
                />
                <button type="button" disabled={disabled || checking || !code} onClick={() => check(code)}
                    className="flex min-w-20 items-center justify-center rounded-sm bg-gray-900 px-5 text-sm font-black text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:opacity-50 dark:bg-white dark:text-gray-900">
                    {checking ? <Loader2 className="h-4 w-4 animate-spin" aria-label="Checking" /> : 'Apply'}
                </button>
            </div>
            {error && <p id="storefront-promo-error" role="alert" className="text-sm font-semibold text-red-700 dark:text-red-400">{error}</p>}
        </div>
    )
}
