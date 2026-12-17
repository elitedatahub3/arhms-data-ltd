'use client'

import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Switch } from '@/components/ui/switch'

/**
 * "Christmas decorations on my shop". Shown only while the admin Christmas theme
 * is on and the owner already has a shop; saves on its own, straight away, so it
 * does not depend on the rest of the setup form.
 */
export function ShopChristmasToggle() {
    const [state, setState] = useState<{ themeOn: boolean; available: boolean; hasShop: boolean; enabled: boolean } | null>(null)
    const [saving, setSaving] = useState(false)

    useEffect(() => {
        fetch('/api/shop/christmas-decor', { cache: 'no-store' })
            .then(r => (r.ok ? r.json() : null))
            .then(data => { if (data) setState(data) })
            .catch(() => {})
    }, [])

    if (!state || !state.themeOn || !state.available || !state.hasShop) return null

    const toggle = async (enabled: boolean) => {
        setSaving(true)
        setState(s => (s ? { ...s, enabled } : s))
        try {
            const res = await fetch('/api/shop/christmas-decor', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ enabled }),
            })
            const payload = await res.json().catch(() => null)
            if (!res.ok) throw new Error(payload?.error || 'Could not save')
            toast.success(enabled ? 'Christmas decorations are on for your shop 🎄' : 'Christmas decorations are off for your shop')
        } catch (e: any) {
            setState(s => (s ? { ...s, enabled: !enabled } : s))
            toast.error(e?.message || 'Could not save')
        } finally {
            setSaving(false)
        }
    }

    return (
        <div className="flex items-center justify-between gap-4 p-4 rounded-2xl border border-[#d4a017]/40 bg-gradient-to-r from-red-50 to-amber-50 dark:from-red-950/30 dark:to-amber-950/20">
            <div className="space-y-0.5">
                <p className="font-bold text-sm">🎄 Christmas decorations on my shop</p>
                <p className="text-xs text-muted-foreground">
                    Snow, a Santa hat on your logo and a Season&apos;s Greetings badge on your storefront. Turn off to keep your usual look.
                </p>
            </div>
            <Switch checked={state.enabled} onCheckedChange={toggle} disabled={saving} aria-label="Christmas decorations on my shop" />
        </div>
    )
}
