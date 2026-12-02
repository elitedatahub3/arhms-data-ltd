'use client'

import { useMemo, useRef, useState } from 'react'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import { ShieldCheck, ArrowRight, Loader2, CheckCircle2, AlertCircle, XCircle, Info, Upload } from 'lucide-react'

type Server = 1 | 2 | 3
type CheckStatus = 'registered' | 'submitted' | 'invalid' | 'not_mtn'

// Same caps as /dashboard/mtn-registration. Server 1 = Agent Portal (submits
// unregistered numbers to MTN), 2 = BundlePortal, 3 = Kuntanii (check only).
const MAX_NUMBERS: Record<Server, number> = { 1: 1000, 2: 200, 3: 500 }

interface VerifyResult {
    number: string
    status: CheckStatus
    reason?: string
}

const RESULT_META: Record<CheckStatus, { title: string; detail: (server: Server) => string; className: string; icon: typeof CheckCircle2 }> = {
    registered: {
        title: 'Registered',
        detail: () => 'can receive MTN data.',
        className: 'bg-green-50 text-green-800 border-green-200 dark:bg-green-900/20 dark:text-green-300 dark:border-green-900/40',
        icon: CheckCircle2,
    },
    submitted: {
        title: 'Not registered yet',
        detail: (server) => server === 1
            ? 'sent to MTN for verification. It can take up to 2 weeks; orders for it are held and delivered once it completes.'
            : 'is not registered. Check it on Server 1 to send it to MTN.',
        className: 'bg-amber-50 text-amber-900 border-amber-200 dark:bg-amber-900/20 dark:text-amber-200 dark:border-amber-900/40',
        icon: AlertCircle,
    },
    invalid: {
        title: 'Invalid number',
        detail: () => 'is not a valid number.',
        className: 'bg-red-50 text-red-800 border-red-200 dark:bg-red-900/20 dark:text-red-300 dark:border-red-900/40',
        icon: XCircle,
    },
    not_mtn: {
        title: 'Not an MTN number',
        detail: () => 'is not MTN, so it does not need verifying.',
        className: 'bg-gray-50 text-gray-700 border-gray-200 dark:bg-gray-800/60 dark:text-gray-300 dark:border-gray-700',
        icon: Info,
    },
}

/** Split a paste on newlines, commas, semicolons, tabs or spaces. */
function parseNumbers(text: string): string[] {
    return text.split(/[\s,;]+/).map(n => n.trim()).filter(Boolean)
}

/**
 * MTN registration check on the data page. The inline field takes one number;
 * tapping Verify opens a dialog where the user picks Server 1, 2 or 3 and can
 * add more numbers (paste or upload) before running the check.
 */
export function MtnVerifyPanel({ className }: { className?: string }) {
    const [phone, setPhone] = useState('')
    const [open, setOpen] = useState(false)
    const [server, setServer] = useState<Server>(1)
    const [text, setText] = useState('')
    const [isChecking, setIsChecking] = useState(false)
    const [isReading, setIsReading] = useState(false)
    const [results, setResults] = useState<VerifyResult[] | null>(null)
    const [checkedServer, setCheckedServer] = useState<Server>(1)
    const [error, setError] = useState<string | null>(null)
    const fileInputRef = useRef<HTMLInputElement>(null)

    const numbers = useMemo(() => parseNumbers(text), [text])
    const maxNumbers = MAX_NUMBERS[server]
    const overLimit = numbers.length > maxNumbers

    const resetOutcome = () => {
        setResults(null)
        setError(null)
    }

    const openDialog = () => {
        // Carry the typed number over; keep whatever was already in the box otherwise.
        const typed = phone.trim()
        if (typed) setText(typed)
        resetOutcome()
        setOpen(true)
    }

    const verify = async () => {
        if (numbers.length === 0 || overLimit || isChecking) return
        setIsChecking(true)
        resetOutcome()
        try {
            const res = await fetch('/api/mtn/check-registration', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ numbers, server }),
            })
            const data = await res.json().catch(() => null)
            if (!res.ok || !Array.isArray(data?.results)) {
                setError(data?.error || 'Could not check these numbers. Please try again.')
                return
            }
            setResults(data.results.map((r: any) => ({
                number: r.normalized || r.input,
                status: r.status,
                reason: r.reason,
            })))
            setCheckedServer(server)
        } catch {
            setError('Network error. Please try again.')
        } finally {
            setIsChecking(false)
        }
    }

    const handleFile = async (file: File | undefined) => {
        if (!file) return
        setIsReading(true)
        resetOutcome()
        try {
            const XLSX = await import('xlsx')
            const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array' })
            const rows = XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]], { header: 1 }) as any[][]
            const found = rows
                .map((row, i) => {
                    const cell = row?.[0]?.toString().trim()
                    if (!cell) return null
                    if (i === 0 && /phone|number|msisdn/i.test(cell)) return null
                    return cell
                })
                .filter(Boolean) as string[]
            if (found.length === 0) {
                setError('No numbers found in the first column of that file.')
                return
            }
            setText(prev => [...parseNumbers(prev), ...found].join('\n'))
        } catch {
            setError('Could not read that file.')
        } finally {
            setIsReading(false)
            if (fileInputRef.current) fileInputRef.current.value = ''
        }
    }

    return (
        <div
            className={cn(
                'w-full max-w-3xl mx-auto rounded-3xl border border-amber-200 dark:border-amber-900/40 bg-gradient-to-br from-amber-50 to-orange-50/60 dark:from-amber-950/30 dark:to-[#1A1A1A] p-4 sm:p-5 shadow-sm',
                className
            )}
        >
            <div className="flex items-start gap-3">
                <div className="bg-amber-100 dark:bg-amber-900/40 p-2 rounded-xl shrink-0">
                    <ShieldCheck className="w-5 h-5 text-amber-600 dark:text-amber-500" />
                </div>
                <div className="min-w-0">
                    <h2 className="text-base font-bold leading-tight">Verify your number first</h2>
                    <p className="text-sm text-muted-foreground mt-0.5">
                        Only verified MTN numbers can receive data. Check yours before you pay.
                    </p>
                </div>
            </div>

            <form
                className="flex gap-2 mt-4"
                onSubmit={(e) => {
                    e.preventDefault()
                    openDialog()
                }}
            >
                <Input
                    type="tel"
                    inputMode="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="e.g. 0241000001"
                    className="h-12 flex-1 min-w-0 rounded-xl bg-white dark:bg-zinc-900 border-amber-200 dark:border-amber-900/40 text-base"
                />
                <button
                    type="submit"
                    className="h-12 px-5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold flex items-center gap-1.5 shrink-0 transition-colors"
                >
                    Verify<ArrowRight className="w-4 h-4" />
                </button>
            </form>

            <button
                type="button"
                onClick={() => { setPhone(''); openDialog() }}
                className="inline-block mt-3 text-sm font-semibold text-amber-700 dark:text-amber-500 hover:underline"
            >
                Have several numbers? Paste many or upload a file
            </button>

            <Dialog open={open} onOpenChange={(o) => { if (!isChecking) setOpen(o) }}>
                <DialogContent className="rounded-3xl sm:rounded-3xl">
                    <DialogHeader className="text-left">
                        <DialogTitle>Verify MTN numbers</DialogTitle>
                        <DialogDescription>
                            Only verified MTN numbers can receive data. Enter one number or many.{' '}
                            {server === 1
                                ? 'If a number is not verified yet, we automatically send it for verification. Check again later.'
                                : `Server ${server} only checks. A number that is not verified is not sent to MTN; use Server 1 for that.`}
                        </DialogDescription>
                    </DialogHeader>

                    <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-muted">
                        {([1, 2, 3] as Server[]).map((s) => (
                            <button
                                key={s}
                                type="button"
                                onClick={() => { setServer(s); resetOutcome() }}
                                disabled={isChecking}
                                className={cn(
                                    'h-10 rounded-xl font-bold text-sm transition-colors',
                                    server === s ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
                                )}
                            >
                                Server {s}
                            </button>
                        ))}
                    </div>

                    <div className="space-y-2">
                        <Textarea
                            value={text}
                            onChange={(e) => { setText(e.target.value); resetOutcome() }}
                            placeholder={'0551234567\n0244000000'}
                            className="min-h-[140px] font-mono text-base rounded-xl"
                            disabled={isChecking}
                        />
                        <div className="flex items-center justify-between gap-2">
                            <span className={cn('text-sm font-medium', overLimit ? 'text-red-600' : 'text-muted-foreground')}>
                                {numbers.length.toLocaleString()} {numbers.length === 1 ? 'number' : 'numbers'} (max {maxNumbers.toLocaleString()})
                            </span>
                            <input
                                ref={fileInputRef}
                                type="file"
                                accept=".xlsx,.xls,.csv,.txt"
                                className="hidden"
                                onChange={(e) => handleFile(e.target.files?.[0])}
                            />
                            <button
                                type="button"
                                onClick={() => fileInputRef.current?.click()}
                                disabled={isChecking || isReading}
                                className="h-9 px-3 rounded-xl border text-sm font-semibold flex items-center gap-1.5 hover:bg-muted transition-colors disabled:opacity-60"
                            >
                                {isReading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                                Upload file
                            </button>
                        </div>
                        <p className="text-xs text-muted-foreground">
                            Separate numbers with a new line or a comma. Ported numbers work too.
                        </p>
                        {overLimit && (
                            <p className="text-xs text-red-600">
                                Too many numbers for Server {server}. Remove {(numbers.length - maxNumbers).toLocaleString()} and try again.
                            </p>
                        )}
                    </div>

                    <button
                        type="button"
                        onClick={verify}
                        disabled={isChecking || overLimit || numbers.length === 0}
                        className="h-12 w-full rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold flex items-center justify-center gap-2 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                        {isChecking
                            ? <><Loader2 className="w-4 h-4 animate-spin" />Checking…</>
                            : <><ShieldCheck className="w-4 h-4" />Verify</>}
                    </button>

                    {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}

                    {results && results.length > 0 && (
                        <div className="space-y-2 max-h-64 overflow-y-auto">
                            {results.map((r, i) => {
                                const meta = RESULT_META[r.status] ?? RESULT_META.invalid
                                const Icon = meta.icon
                                return (
                                    <div key={`${r.number}-${i}`} className={cn('flex items-start gap-2 rounded-xl border p-3', meta.className)}>
                                        <Icon className="w-5 h-5 shrink-0 mt-0.5" />
                                        <div className="min-w-0 text-sm">
                                            <p className="font-bold">{meta.title}</p>
                                            <p className="mt-0.5 opacity-90">
                                                {r.reason || <><span className="font-mono">{r.number}</span> {meta.detail(checkedServer)}</>}
                                            </p>
                                        </div>
                                    </div>
                                )
                            })}
                        </div>
                    )}
                </DialogContent>
            </Dialog>
        </div>
    )
}
