import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'

/** Plain, readable layout shared by /privacy, /terms and /account-deletion. */
export function LegalPage({ title, updated, children }: { title: string; updated: string; children: React.ReactNode }) {
    return (
        <main className="min-h-screen bg-background">
            <div className="mx-auto max-w-2xl px-5 py-10">
                <Link href="/" className="inline-flex items-center gap-2 text-sm font-medium text-muted-foreground hover:text-foreground">
                    <ArrowLeft className="h-4 w-4" /> ARHMS TECHNOLOGIES
                </Link>
                <h1 className="mt-6 text-3xl font-black tracking-tight text-foreground">{title}</h1>
                <p className="mt-1 text-sm text-muted-foreground">Last updated {updated}</p>
                <div className="mt-8 space-y-6 text-[15px] leading-relaxed text-foreground/90 [&_h2]:mt-8 [&_h2]:text-lg [&_h2]:font-bold [&_h2]:text-foreground [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:space-y-1 [&_ol]:list-decimal [&_ol]:pl-5 [&_ol]:space-y-1 [&_a]:text-blue-600 [&_a]:underline">
                    {children}
                </div>
            </div>
        </main>
    )
}

/** wa.me link for the admin WhatsApp number from site settings, or null. */
export function whatsappLink(phone: string | null | undefined): string | null {
    const digits = (phone || '').replace(/\D/g, '')
    if (!digits) return null
    const intl = digits.startsWith('0') ? `233${digits.slice(1)}` : digits
    return `https://wa.me/${intl}`
}
