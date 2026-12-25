/**
 * Test: MTN registration gate — the fail-closed USSD path
 *
 * checkMtnRegistrationStrict() is the one place in the codebase where an
 * unanswerable supplier check STOPS a sale rather than letting it through, so the
 * property worth pinning is the asymmetry itself: every outcome that is not a
 * confirmed "registered" must refuse, while the fail-open batch path it shares its
 * internals with keeps letting those same outcomes past.
 *
 * The two entry points share resolveRegistrationStatuses(), so a regression in that
 * shared helper would silently flip one of them. These cases run both against the
 * same stubbed supplier answers to catch exactly that.
 *
 * Note what is NOT covered here: the public API v1 does not call this module at all.
 * The dashboard does — all three of its purchase routes refuse — but through the
 * fail-open batch path, not the strict one. The import-graph assertions at the end of
 * this file are what pin which surface is which.
 *
 * Stubs the database and the Agent Portal call — no network, no DB.
 *
 * Run (the compiler options are required — tsconfig.json targets the Next.js
 * bundler, and this needs CommonJS for the require() hook below):
 *
 *   TS_NODE_COMPILER_OPTIONS='{"module":"commonjs","moduleResolution":"node"}' \
 *     npx ts-node --transpile-only scripts/test-mtn-gate-strict.ts
 *
 * Exit code: 0 = all pass, 1 = any fail
 */

import Module from 'module'
import path from 'path'

// ── Stubs ────────────────────────────────────────────────────────────────────────
// verifyMtnWhitelist is the upstream call. Intercept it at require() time so the
// module under test can be imported normally, with its real phone validation intact.
//
// The same hook resolves the '@/' alias by hand. tsconfig.json declares paths with
// no baseUrl (the Next.js convention), which tsconfig-paths/register refuses to use,
// so doing it here keeps the test runnable with plain ts-node and no extra setup.

type UpstreamMode = 'allow' | 'deny' | 'fail'
let upstreamMode: UpstreamMode = 'deny'
let upstreamCalls = 0
/** BundlePortal's verify_number — a second opinion that can only let a number through. */
let bundlePortalMode: UpstreamMode = 'deny'
let bundlePortalCalls = 0
/** The routes the gate asked BundlePortal to check on the last call. */
let bundlePortalRoutes: readonly string[] | undefined
/** Kuntanii (Server 3) verify — like BundlePortal, can only let a number through. */
let kuntaniiMode: UpstreamMode = 'deny'
let kuntaniiCalls = 0
/** How long each stubbed server takes to answer. Honours the caller's timeoutMs like a real abort. */
let upstreamDelayMs = 0
let bundlePortalDelayMs = 0

/** Wait `delayMs`, or reject at `timeoutMs` first — what AbortSignal.timeout does to fetch. */
function answerAfter(delayMs: number, timeoutMs?: number): Promise<void> {
    if (delayMs <= 0) return Promise.resolve()
    return new Promise((resolve, reject) => {
        if (timeoutMs && timeoutMs < delayMs) {
            setTimeout(() => reject(new Error('The operation was aborted due to timeout')), timeoutMs)
        } else {
            setTimeout(resolve, delayMs)
        }
    })
}

const REPO_ROOT = path.resolve(__dirname, '..')

const originalLoad = (Module as any)._load
;(Module as any)._load = function (request: string, parent: unknown, isMain: boolean) {
    if (request === '@/lib/agentportal-service') {
        return {
            verifyMtnWhitelist: async (msisdns: string[], options?: { timeoutMs?: number }) => {
                upstreamCalls++
                try {
                    await answerAfter(upstreamDelayMs, options?.timeoutMs)
                } catch (e: any) {
                    // The real client catches the abort and reports a failure.
                    return { success: false, allowed: new Set<string>(), error: e.message }
                }
                if (upstreamMode === 'fail') {
                    return { success: false, allowed: new Set<string>(), error: 'stubbed outage' }
                }
                return {
                    success: true,
                    allowed: upstreamMode === 'allow' ? new Set(msisdns) : new Set<string>(),
                }
            },
        }
    }
    if (request === '@/lib/bundleportal-service') {
        return {
            verifyMtnNumbers: async (msisdns: string[], _concurrency?: number, options?: { timeoutMs?: number; routes?: readonly string[] }) => {
                bundlePortalCalls++
                bundlePortalRoutes = options?.routes
                try {
                    await answerAfter(bundlePortalDelayMs, options?.timeoutMs)
                } catch (e: any) {
                    return { success: false, allowed: new Set<string>(), inFlight: new Set<string>(), failed: new Set(msisdns), error: e.message }
                }
                if (bundlePortalMode === 'fail') {
                    return { success: false, allowed: new Set<string>(), inFlight: new Set<string>(), failed: new Set(msisdns), error: 'stubbed outage' }
                }
                return {
                    success: true,
                    allowed: bundlePortalMode === 'allow' ? new Set(msisdns) : new Set<string>(),
                    inFlight: new Set<string>(),
                    failed: new Set<string>(),
                }
            },
        }
    }
    if (request === '@/lib/kuntanii-verify') {
        return {
            verifyKuntaniiForGate: async (msisdns: string[]) => {
                kuntaniiCalls++
                if (kuntaniiMode === 'fail') return { success: false, allowed: new Set<string>(), failed: new Set(msisdns), reasons: new Map(), error: 'stubbed outage' }
                return { success: true, allowed: kuntaniiMode === 'allow' ? new Set(msisdns) : new Set<string>(), failed: new Set<string>(), reasons: new Map() }
            },
        }
    }
    if (request.startsWith('@/')) {
        return originalLoad.apply(this, [path.join(REPO_ROOT, request.slice(2)), parent, isMain])
    }
    return originalLoad.apply(this, [request, parent, isMain])
}

/**
 * Minimal supabase double. Only the shapes the gate uses:
 *   .from('admin_settings').select(c).in('key', keys)   → settings read
 *   .from(t).select(c).in(k, vals)                      → cache read
 *   .from(t).upsert(rows, opts)                         → cache write
 * `settings` maps admin_settings key → value; a missing key is an absent row.
 * Cache always misses, so every case reaches the stubbed upstream.
 */
function makeSupabase(settings: Record<string, string>) {
    return {
        from(table: string) {
            return {
                select() {
                    return {
                        in: async () => table === 'admin_settings'
                            ? { data: Object.entries(settings).map(([key, value]) => ({ key, value })), error: null }
                            : { data: [], error: null },
                    }
                },
                upsert: async () => ({ error: null }),
            }
        },
    }
}

// eslint-disable-next-line @typescript-eslint/no-var-requires
const gate = require('@/lib/mtn-registration-gate')
const {
    checkMtnRegistrationStrict,
    checkMtnRegistrationBatch,
    clearGateSettingsCache,
    MTN_GATE_KEYS,
    MTN_GATE_SERVER_KEYS,
    LEGACY_MTN_GATE_KEY,
    USSD_NOT_REGISTERED_MESSAGE,
    USSD_REGISTRATION_UNVERIFIABLE_MESSAGE,
} = gate

// A real MTN number, so validateGhanaianPhone accepts it.
const MTN = '0241234567'
/** Telecel prefix — valid Ghanaian number, wrong network for an MTN bundle. */
const TELECEL = '0201234567'

interface Case {
    name: string
    enabled: boolean
    upstream: UpstreamMode
    /** BundlePortal's answer. Defaults to deny. */
    bundlePortal?: UpstreamMode
    phone: string
    network: string
    wantBlocked: boolean
    wantReason?: 'unregistered' | 'unverifiable'
    /** What the fail-OPEN batch path must say about the same inputs. */
    wantBatchGated: boolean
}

const cases: Case[] = [
    {
        name: 'gate off → allowed, upstream never called',
        enabled: false, upstream: 'deny', phone: MTN, network: 'MTN',
        wantBlocked: false, wantBatchGated: false,
    },
    {
        name: 'registered → allowed',
        enabled: true, upstream: 'allow', phone: MTN, network: 'MTN',
        wantBlocked: false, wantBatchGated: false,
    },
    {
        name: 'unregistered → REFUSED',
        enabled: true, upstream: 'deny', phone: MTN, network: 'MTN',
        wantBlocked: true, wantReason: 'unregistered', wantBatchGated: true,
    },
    {
        name: 'supplier outage → REFUSED (fail closed; batch stays fail open)',
        enabled: true, upstream: 'fail', phone: MTN, network: 'MTN',
        wantBlocked: true, wantReason: 'unverifiable', wantBatchGated: false,
    },
    {
        name: 'Special MTN Mashup → exempt even when unregistered',
        enabled: true, upstream: 'deny', phone: MTN, network: 'Special MTN Mashup',
        wantBlocked: false, wantBatchGated: false,
    },
    {
        name: 'EXPRESS MTN → exempt even when unregistered',
        enabled: true, upstream: 'deny', phone: MTN, network: 'EXPRESS MTN',
        wantBlocked: false, wantBatchGated: false,
    },
    {
        name: 'Telecel number on an MTN bundle → exempt (mis-typed, not unregistered)',
        enabled: true, upstream: 'deny', phone: TELECEL, network: 'MTN',
        wantBlocked: false, wantBatchGated: false,
    },
    {
        name: 'Agent Portal refuses, BundlePortal accepts → allowed',
        enabled: true, upstream: 'deny', bundlePortal: 'allow', phone: MTN, network: 'MTN',
        wantBlocked: false, wantBatchGated: false,
    },
    {
        name: 'Agent Portal outage, BundlePortal accepts → allowed (USSD no longer refuses)',
        enabled: true, upstream: 'fail', bundlePortal: 'allow', phone: MTN, network: 'MTN',
        wantBlocked: false, wantBatchGated: false,
    },
    {
        name: 'Agent Portal refuses, BundlePortal outage → REFUSED (unchanged)',
        enabled: true, upstream: 'deny', bundlePortal: 'fail', phone: MTN, network: 'MTN',
        wantBlocked: true, wantReason: 'unregistered', wantBatchGated: true,
    },
    {
        name: 'both outages → REFUSED on USSD, fail open on web',
        enabled: true, upstream: 'fail', bundlePortal: 'fail', phone: MTN, network: 'MTN',
        wantBlocked: true, wantReason: 'unverifiable', wantBatchGated: false,
    },
    {
        name: 'Agent Portal accepts → allowed whatever BundlePortal says',
        enabled: true, upstream: 'allow', bundlePortal: 'fail', phone: MTN, network: 'MTN',
        wantBlocked: false, wantBatchGated: false,
    },
]

async function main() {
    let passed = 0
    let failed = 0

    for (const c of cases) {
        upstreamMode = c.upstream
        bundlePortalMode = c.bundlePortal ?? 'deny'
        bundlePortalCalls = 0
        upstreamCalls = 0
        clearGateSettingsCache()

        // Strict (USSD) path. `enabled` is passed in, so the DB stub is irrelevant here.
        const strict = await checkMtnRegistrationStrict(
            makeSupabase({}), c.phone, c.network, { enabled: c.enabled }
        )
        const strictCalls = upstreamCalls + bundlePortalCalls

        // Batch (web) path, same inputs, gate state read from the DB stub instead.
        upstreamCalls = 0
        clearGateSettingsCache()
        const batch = await checkMtnRegistrationBatch(
            makeSupabase({ [MTN_GATE_KEYS.site]: c.enabled ? 'true' : 'false' }),
            [{ phoneNumber: c.phone, packageNetwork: c.network }],
            'site'
        )

        const problems: string[] = []
        if (strict.blocked !== c.wantBlocked) {
            problems.push(`strict.blocked=${strict.blocked}, want ${c.wantBlocked}`)
        }
        if (c.wantReason && strict.reason !== c.wantReason) {
            problems.push(`strict.reason=${strict.reason}, want ${c.wantReason}`)
        }
        const batchGated = batch.unregistered.length > 0
        if (batchGated !== c.wantBatchGated) {
            problems.push(`batch gated=${batchGated}, want ${c.wantBatchGated}`)
        }
        if (!c.enabled && strictCalls !== 0) {
            problems.push(`upstream called ${strictCalls}x while gate off`)
        }

        if (problems.length === 0) {
            console.log(`  PASS  ${c.name}`)
            passed++
        } else {
            console.log(`  FAIL  ${c.name}`)
            for (const p of problems) console.log(`          ${p}`)
            failed++
        }
    }

    // ── Per-surface toggles ──────────────────────────────────────────────────────
    // Shop and main site switch independently; a surface whose own key was never
    // written follows the pre-split legacy key, and an explicit 'false' beats it.
    console.log('')
    upstreamMode = 'deny'
    const surfaceCases: Array<{ name: string; settings: Record<string, string>; shop: boolean; site: boolean }> = [
        { name: 'no rows → both off', settings: {}, shop: false, site: false },
        { name: 'shop on, site off', settings: { [MTN_GATE_KEYS.shop]: 'true', [MTN_GATE_KEYS.site]: 'false' }, shop: true, site: false },
        { name: 'site on, shop off', settings: { [MTN_GATE_KEYS.shop]: 'false', [MTN_GATE_KEYS.site]: 'true' }, shop: false, site: true },
        { name: 'legacy on, no new rows → both on', settings: { [LEGACY_MTN_GATE_KEY]: 'true' }, shop: true, site: true },
        { name: 'legacy on, shop explicitly off', settings: { [LEGACY_MTN_GATE_KEY]: 'true', [MTN_GATE_KEYS.shop]: 'false' }, shop: false, site: true },
    ]
    for (const sc of surfaceCases) {
        const got: Record<string, boolean> = {}
        for (const surface of ['shop', 'site'] as const) {
            clearGateSettingsCache()
            const r = await checkMtnRegistrationBatch(
                makeSupabase(sc.settings), [{ phoneNumber: MTN, packageNetwork: 'MTN' }], surface
            )
            got[surface] = r.unregistered.length > 0
        }
        if (got.shop === sc.shop && got.site === sc.site) {
            console.log(`  PASS  ${sc.name}`)
            passed++
        } else {
            console.log(`  FAIL  ${sc.name}: shop=${got.shop} site=${got.site}, want shop=${sc.shop} site=${sc.site}`)
            failed++
        }
    }

    // ── Per-server budgets (USSD) ────────────────────────────────────────────────
    // Each server gets its own budget, and the first "registered" settles it. These
    // use the strict path's real defaults, so they take a few seconds of wall time.
    console.log('')
    const timingCases: Array<{
        name: string; ap: UpstreamMode; apDelay: number; bp: UpstreamMode; bpDelay: number
        wantBlocked: boolean; wantReason?: string; maxMs: number; minMs?: number
    }> = [
        { name: 'Server 2 says yes after 3s, Server 1 says no at once -> allowed (was refused at 1.5s)',
          ap: 'deny', apDelay: 0, bp: 'allow', bpDelay: 3000, wantBlocked: false, maxMs: 3600, minMs: 2900 },
        { name: 'Server 2 says yes at once, Server 1 hangs 3s -> allowed without waiting',
          ap: 'allow', apDelay: 3000, bp: 'allow', bpDelay: 0, wantBlocked: false, maxMs: 500 },
        { name: 'Server 1 says yes at once, Server 2 hangs -> allowed without waiting',
          ap: 'allow', apDelay: 0, bp: 'deny', bpDelay: 3000, wantBlocked: false, maxMs: 500 },
        { name: 'Server 1 no at once, Server 2 no after 1s -> waits for both, REFUSED unregistered',
          ap: 'deny', apDelay: 0, bp: 'deny', bpDelay: 1000, wantBlocked: true, wantReason: 'unregistered', maxMs: 1600, minMs: 900 },
        { name: 'both servers past their budgets -> REFUSED unverifiable inside ~4s',
          ap: 'allow', apDelay: 9000, bp: 'allow', bpDelay: 9000, wantBlocked: true, wantReason: 'unverifiable', maxMs: 4600, minMs: 3900 },
    ]
    for (const tc of timingCases) {
        upstreamMode = tc.ap; upstreamDelayMs = tc.apDelay
        bundlePortalMode = tc.bp; bundlePortalDelayMs = tc.bpDelay
        const started = Date.now()
        const r = await checkMtnRegistrationStrict(makeSupabase({}), MTN, 'MTN', { enabled: true })
        const ms = Date.now() - started
        const problems: string[] = []
        if (r.blocked !== tc.wantBlocked) problems.push(`blocked=${r.blocked}, want ${tc.wantBlocked}`)
        if (tc.wantReason && r.reason !== tc.wantReason) problems.push(`reason=${r.reason}, want ${tc.wantReason}`)
        if (ms > tc.maxMs) problems.push(`took ${ms}ms, want <= ${tc.maxMs}ms`)
        if (tc.minMs && ms < tc.minMs) problems.push(`took ${ms}ms, want >= ${tc.minMs}ms`)
        if (problems.length === 0) {
            console.log(`  PASS  ${tc.name} (${ms}ms)`)
            passed++
        } else {
            console.log(`  FAIL  ${tc.name}`)
            for (const p of problems) console.log(`          ${p}`)
            failed++
        }
    }
    upstreamDelayMs = 0
    bundlePortalDelayMs = 0

    // ── Server switches (Server 1/2/3) and Server 2 routes ──────────────────────
    console.log('')
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { clearMtnRouteSettingCache } = require('@/lib/bundleportal-mtn-routes')
    const S = (s1: boolean, s2: boolean, s3: boolean) => ({ server1: s1, server2: s2, server3: s3 })
    const serverCases: Array<{
        name: string; servers: { server1: boolean; server2: boolean; server3: boolean }
        ap: UpstreamMode; bp: UpstreamMode; kt: UpstreamMode
        wantBlocked: boolean; wantReason?: string
        wantCalls: { ap: number; bp: number; kt: number }
        route?: string; wantRoutes?: string[]
    }> = [
        { name: 'S1 off, S2 approves -> passes, Agent Portal never asked', servers: S(false, true, false), ap: 'allow', bp: 'allow', kt: 'deny', wantBlocked: false, wantCalls: { ap: 0, bp: 1, kt: 0 } },
        { name: 'S1 off, S2 says no -> REFUSED unregistered', servers: S(false, true, false), ap: 'allow', bp: 'deny', kt: 'deny', wantBlocked: true, wantReason: 'unregistered', wantCalls: { ap: 0, bp: 1, kt: 0 } },
        { name: 'S1 off, S2 fails -> REFUSED unverifiable', servers: S(false, true, false), ap: 'allow', bp: 'fail', kt: 'deny', wantBlocked: true, wantReason: 'unverifiable', wantCalls: { ap: 0, bp: 1, kt: 0 } },
        { name: 'only S3 on, Kuntanii approves -> passes', servers: S(false, false, true), ap: 'deny', bp: 'deny', kt: 'allow', wantBlocked: false, wantCalls: { ap: 0, bp: 0, kt: 1 } },
        { name: 'only S3 on, Kuntanii says no -> REFUSED unregistered', servers: S(false, false, true), ap: 'allow', bp: 'allow', kt: 'deny', wantBlocked: true, wantReason: 'unregistered', wantCalls: { ap: 0, bp: 0, kt: 1 } },
        { name: 'S1 no, S3 approves -> passes', servers: S(true, false, true), ap: 'deny', bp: 'allow', kt: 'allow', wantBlocked: false, wantCalls: { ap: 1, bp: 0, kt: 1 } },
        { name: 'S1 no, S2 off (even though it would approve) -> REFUSED', servers: S(true, false, false), ap: 'deny', bp: 'allow', kt: 'allow', wantBlocked: true, wantReason: 'unregistered', wantCalls: { ap: 1, bp: 0, kt: 0 } },
        { name: 'S1 no, S3 fails -> still REFUSED unregistered (S1 decides)', servers: S(true, false, true), ap: 'deny', bp: 'deny', kt: 'fail', wantBlocked: true, wantReason: 'unregistered', wantCalls: { ap: 1, bp: 0, kt: 1 } },
        { name: 'every server off -> check skipped, nothing asked', servers: S(false, false, false), ap: 'deny', bp: 'deny', kt: 'deny', wantBlocked: false, wantCalls: { ap: 0, bp: 0, kt: 0 } },
        { name: 'route Auto -> S2 checks MTN 3, MTN 2, MTN', servers: S(false, true, false), ap: 'deny', bp: 'allow', kt: 'deny', wantBlocked: false, wantCalls: { ap: 0, bp: 1, kt: 0 }, route: 'auto', wantRoutes: ['mtn_3', 'mtn_2', 'mtn'] },
        { name: 'route MTN 2 picked -> S2 checks MTN 2 only', servers: S(false, true, false), ap: 'deny', bp: 'allow', kt: 'deny', wantBlocked: false, wantCalls: { ap: 0, bp: 1, kt: 0 }, route: 'mtn_2', wantRoutes: ['mtn_2'] },
    ]
    for (const tc of serverCases) {
        upstreamMode = tc.ap; bundlePortalMode = tc.bp; kuntaniiMode = tc.kt
        upstreamCalls = 0; bundlePortalCalls = 0; kuntaniiCalls = 0; bundlePortalRoutes = undefined
        clearGateSettingsCache(); clearMtnRouteSettingCache()
        const db = makeSupabase(tc.route ? { fulfillment_settings: JSON.stringify({ bundleportal_mtn_route: tc.route }) } : {})
        const r = await checkMtnRegistrationStrict(db, MTN, 'MTN', { enabled: true, servers: tc.servers })
        const problems: string[] = []
        if (r.blocked !== tc.wantBlocked) problems.push(`blocked=${r.blocked}, want ${tc.wantBlocked}`)
        if (tc.wantReason && r.reason !== tc.wantReason) problems.push(`reason=${r.reason}, want ${tc.wantReason}`)
        const calls = { ap: upstreamCalls, bp: bundlePortalCalls, kt: kuntaniiCalls }
        if (JSON.stringify(calls) !== JSON.stringify(tc.wantCalls)) problems.push(`calls=${JSON.stringify(calls)}, want ${JSON.stringify(tc.wantCalls)}`)
        if (tc.wantRoutes && JSON.stringify(bundlePortalRoutes) !== JSON.stringify(tc.wantRoutes)) problems.push(`routes=${JSON.stringify(bundlePortalRoutes)}, want ${JSON.stringify(tc.wantRoutes)}`)
        if (problems.length === 0) { console.log(`  PASS  ${tc.name}`); passed++ }
        else { console.log(`  FAIL  ${tc.name}`); for (const p of problems) console.log(`          ${p}`); failed++ }
    }

    // The web (batch) path reads the switches from admin_settings.
    upstreamMode = 'deny'; bundlePortalMode = 'deny'; kuntaniiMode = 'allow'
    upstreamCalls = 0; bundlePortalCalls = 0; kuntaniiCalls = 0
    clearGateSettingsCache()
    const web = await checkMtnRegistrationBatch(makeSupabase({
        [MTN_GATE_KEYS.site]: 'true',
        [MTN_GATE_SERVER_KEYS.server2]: 'false',
        [MTN_GATE_SERVER_KEYS.server3]: 'true',
    }), [{ phoneNumber: MTN, packageNetwork: 'MTN' }], 'site')
    if (web.unregistered.length === 0 && bundlePortalCalls === 0 && kuntaniiCalls === 1) {
        console.log('  PASS  web path: switches read from admin_settings (S2 off, S3 approves -> passes)'); passed++
    } else {
        console.log('  FAIL  web path switches', { unregistered: web.unregistered, bundlePortalCalls, kuntaniiCalls }); failed++
    }
    clearGateSettingsCache()

    // The messages are read off a feature-phone screen and sent through Hubtel, which
    // throws on non-ASCII and truncates past ~160 chars.
    console.log('')
    for (const [name, msg] of [
        ['USSD_NOT_REGISTERED_MESSAGE', USSD_NOT_REGISTERED_MESSAGE],
        ['USSD_REGISTRATION_UNVERIFIABLE_MESSAGE', USSD_REGISTRATION_UNVERIFIABLE_MESSAGE],
    ] as Array<[string, string]>) {
        const ascii = /^[\x20-\x7E]*$/.test(msg)
        if (ascii && msg.length < 160) {
            console.log(`  PASS  ${name} (${msg.length} chars, ASCII)`)
            passed++
        } else {
            console.log(`  FAIL  ${name}: len=${msg.length} ascii=${ascii}`)
            failed++
        }
    }

    // ── Developer API check (POST /api/v2/mtn/check) ─────────────────────────────
    // Must give the same answer the purchase gate would: Agent Portal OR BundlePortal,
    // with can_buy false only for invalid input or a confirmed-unregistered number
    // while the API Users switch is on.
    console.log('')
    const { checkMtnNumbersForApi } = gate
    const apiCases: Array<{
        name: string; apiGate: boolean; ap: UpstreamMode; bp: UpstreamMode
        numbers: string[]; want: Array<[string, boolean]>; wantUpstream?: boolean
    }> = [
        { name: 'registered on Agent Portal', apiGate: true, ap: 'allow', bp: 'deny',
          numbers: [MTN], want: [['registered', true]] },
        { name: 'registered on BundlePortal only', apiGate: true, ap: 'deny', bp: 'allow',
          numbers: [MTN], want: [['registered', true]] },
        { name: 'on neither, API gate ON -> cannot buy', apiGate: true, ap: 'deny', bp: 'deny',
          numbers: [MTN], want: [['not_registered', false]] },
        { name: 'on neither, API gate OFF -> can still buy', apiGate: false, ap: 'deny', bp: 'deny',
          numbers: [MTN], want: [['not_registered', true]] },
        { name: 'both servers down -> unknown, can buy (gate fails open)', apiGate: true, ap: 'fail', bp: 'fail',
          numbers: [MTN], want: [['unknown', true]] },
        { name: 'Telecel and malformed numbers never reach a supplier', apiGate: true, ap: 'deny', bp: 'deny',
          numbers: [TELECEL, '12'], want: [['not_mtn', true], ['invalid', false]], wantUpstream: false },
        { name: 'order kept; duplicate and +233 forms collapse to one lookup', apiGate: true, ap: 'allow', bp: 'deny',
          numbers: [MTN, '+233241234567', TELECEL], want: [['registered', true], ['registered', true], ['not_mtn', true]] },
    ]
    for (const c of apiCases) {
        clearGateSettingsCache()
        upstreamMode = c.ap; bundlePortalMode = c.bp
        upstreamDelayMs = 0; bundlePortalDelayMs = 0
        upstreamCalls = 0; bundlePortalCalls = 0
        const supabase = makeSupabase(c.apiGate ? { [MTN_GATE_KEYS.api]: 'true' } : {})
        const { items, gateOn } = await checkMtnNumbersForApi(supabase, c.numbers)
        const problems: string[] = []
        if (gateOn !== c.apiGate) problems.push(`gateOn=${gateOn}`)
        if (items.length !== c.numbers.length) problems.push(`${items.length} results for ${c.numbers.length} inputs`)
        c.want.forEach(([status, canBuy], i) => {
            const got = items[i]
            if (!got || got.status !== status || got.can_buy !== canBuy || got.input !== c.numbers[i]) {
                problems.push(`#${i} got ${got?.status}/${got?.can_buy}, want ${status}/${canBuy}`)
            }
        })
        if (c.wantUpstream === false && (upstreamCalls + bundlePortalCalls) !== 0) problems.push('a supplier was called')
        if (c.numbers.length === 3 && upstreamCalls !== 1) problems.push(`Agent Portal called ${upstreamCalls}x, want 1`)
        if (problems.length === 0) { console.log(`  PASS  api check: ${c.name}`); passed++ }
        else { console.log(`  FAIL  api check: ${c.name}: ${problems.join('; ')}`); failed++ }
    }

    // ── Surface wiring ───────────────────────────────────────────────────────────
    // Which routes import this module is a product decision, not an implementation
    // detail: the developer API is gated only by its own "API Users" switch, and each dashboard purchase route is gated
    // ON PURPOSE. Either is exactly the kind of thing a later refactor flips by
    // accident, and no type error or unit test would catch it — so assert the import
    // graph directly.
    console.log('')
    const fs = require('fs') as typeof import('fs')
    const pathMod = require('path') as typeof import('path')

    // The gate is bundled into the EDGE USSD route: nothing it imports may reach
    // Node-only code. kuntanii-service lazily imports web-push (http/https/net), which
    // broke the production build once.
    {
        const gateSrc = fs.readFileSync(pathMod.join(REPO_ROOT, 'lib/mtn-registration-gate.ts'), 'utf8')
        const verifySrc = fs.readFileSync(pathMod.join(REPO_ROOT, 'lib/kuntanii-verify.ts'), 'utf8')
        const bad = /from\s+['"]@\/lib\/(kuntanii-service|web-push)['"]/.test(gateSrc)
            || /from\s+['"]|import\(/.test(verifySrc)
        if (bad) { console.log('  FAIL  gate must not import kuntanii-service/web-push; kuntanii-verify must import nothing'); failed++ }
        else { console.log('  PASS  gate imports stay edge-safe'); passed++ }
    }

    const MUST_NOT_GATE = [
        // The page reads the 409 body and shows the dialog. It must not import the gate
        // module itself — that would pull the supplier client into the browser bundle.
        'app/dashboard/data-packages/page.tsx',
    ]
    const MUST_GATE = [
        'app/api/shop/initialize/route.ts',
        'app/api/hubtel/interact/route.ts',
        'app/api/orders/purchase/route.ts',
        'app/api/orders/bulk-purchase/route.ts',
        'app/api/orders/gateway-init/route.ts',
    ]

    /** Real import of the gate module, ignoring the prose in comments about it. */
    const importsGate = (file: string): boolean => {
        const src = fs.readFileSync(pathMod.join(REPO_ROOT, file), 'utf8')
        return /^\s*import\s[\s\S]*?from\s+['"]@\/lib\/mtn-registration-gate['"]/m.test(src)
            || /import\(\s*['"]@\/lib\/mtn-registration-gate['"]/.test(src)
    }

    for (const file of MUST_NOT_GATE) {
        if (importsGate(file)) {
            console.log(`  FAIL  ${file} must NOT import the gate (dashboard/API are ungated)`)
            failed++
        } else {
            console.log(`  PASS  ${file} is ungated`)
            passed++
        }
    }
    // The developer API data routes are gated, and ONLY under the 'api' surface: gating them
    // under 'site' would let the main-site switch start refusing integrators' orders.
    const API_GATED = [
        'app/api/v1/data/purchase/route.ts',
        'app/api/v1/data/bulk/route.ts',
        'app/api/v2/data/purchase/route.ts',
        'app/api/v2/data/bulk/route.ts',
    ]
    for (const file of API_GATED) {
        const src = fs.readFileSync(pathMod.join(REPO_ROOT, file), 'utf8')
        const ok = importsGate(file) && /'api'\s*\)/.test(src) && !/'(site|shop)'\s*\)/.test(src)
        console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${file} is gated by the API Users switch only`)
        if (ok) passed++; else failed++
    }
    for (const file of MUST_GATE) {
        if (importsGate(file)) {
            console.log(`  PASS  ${file} is gated`)
            passed++
        } else {
            console.log(`  FAIL  ${file} must import the gate (storefront/USSD are gated)`)
            failed++
        }
    }

    console.log(`\n${passed} passed, ${failed} failed`)
    process.exit(failed === 0 ? 0 : 1)
}

main()
