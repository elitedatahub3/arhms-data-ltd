/**
 * MTN Registration Gate
 *
 * An MTN number that is not enabled ("whitelisted") on the Agent Portal account
 * cannot receive data. Historically we only found that out at fulfillment time —
 * after the wallet was debited — and the order sat pending with no explanation.
 *
 * This module moves the check in front of payment, on the surfaces that use it.
 *
 * WHERE IT RUNS, and why each one refuses:
 *
 *   • Shop storefront (/api/shop/initialize) — REFUSES. A guest has no account, so a
 *     held order is one they can neither track nor chase.
 *
 *   • USSD (/api/hubtel/interact) — REFUSES, and fails closed. A caller cannot be
 *     shown a dialog, cannot be told anything after the line drops, and cannot be
 *     refunded in-session.
 *
 *   • Dashboard — REFUSES, across all three of its purchase routes:
 *     /api/orders/purchase, /api/orders/bulk-purchase and /api/orders/gateway-init.
 *     Added by explicit request: a pending order an agent cannot explain to their own
 *     customer is worth less than a clear "not yet". All three must stay gated together
 *     — leaving any one open is a way to buy the same number the others just refused,
 *     and Direct Pay (gateway-init) takes the money before an order row exists at all.
 *     A bulk batch refuses whole, so an agent never has to reconcile a part-charged paste.
 *
 * The public API v1 deliberately does NOT call this. An integrator's order is accepted,
 * the supplier rejects it at fulfillment time and auto-submits the number to MTN, and it
 * stays pending for the auto-refulfill cron to deliver once the number is enabled. That
 * is the behaviour that predates this module, kept so a live integration never starts
 * seeing an error code it was not written to handle.
 *
 * So do not "restore consistency" by wiring this into an API v1 route. That exemption
 * is the requirement; scripts/test-mtn-gate-strict.ts asserts the whole import graph.
 *
 * A number counts as registered if ANY switched-on server approves it: Agent Portal
 * (Server 1), BundlePortal (Server 2, on the routes the BundlePortal MTN route setting
 * names: all three on Auto) or Kuntanii (Server 3). Each has an admin switch
 * (MTN_GATE_SERVER_KEYS; defaults 1 and 2 on, 3 off). They are asked in parallel. While
 * Server 1 is on it alone decides "unregistered" vs "unknown"; the others can only turn
 * a refusal into a pass, and their answers are not cached (the cache's positives are
 * permanent and mean "Agent Portal enabled", so the cache is ignored while Server 1 is
 * off). With every server off the check is skipped.
 *
 * Three things worth knowing before you change anything here:
 *
 *   1. Checking is NOT read-only. verifyMtnWhitelist() auto-submits any number that
 *      is not yet enabled, as a side effect of the same upstream call. There is no
 *      check-only endpoint. So merely reaching this code starts the registration —
 *      which is what makes "try again in two weeks" an honest thing to tell someone
 *      we just refused.
 *
 *   2. It fails OPEN, with one named exception. A supplier outage must not stop MTN
 *      sales, so anything we cannot answer confidently resolves to "not gated" and the
 *      order proceeds as pending — the whitelistPending path in fulfillOrder() is still
 *      the backstop it always was. The exception is checkMtnRegistrationStrict(), used
 *      only by USSD, which fails CLOSED; see the note on that function for why.
 *
 *   3. It is off by default, and two toggles are the ONLY thing controlling it:
 *      mtn_registration_gate_shop_enabled (shop storefronts) and
 *      mtn_registration_gate_site_enabled (the main site: dashboard + USSD). Every
 *      caller names its surface, so one can be on while the other is off. Either runs
 *      the check regardless of which supplier currently fulfils MTN — see
 *      loadGateSettings for why that is a deliberate choice with a real cost attached.
 */
import { verifyMtnWhitelist } from '@/lib/agentportal-service'
import { verifyMtnNumbers as verifyBundlePortalNumbers } from '@/lib/bundleportal-service'
import { loadMtnRouteSetting, routesToVerify } from '@/lib/bundleportal-mtn-routes'
import { verifyKuntaniiNumbers } from '@/lib/kuntanii-service'
import { validateGhanaianPhone } from '@/lib/phone-validation'
import { redactIdentifier } from '@/lib/safe-log'
import {
    ALL_MTN_GATE_KEYS,
    DEFAULT_GATE_SERVERS,
    resolveGateEnabled,
    resolveGateServers,
    type GateServer,
    type GateServers,
    type GateSurface,
} from '@/lib/mtn-gate-keys'

export {
    ALL_MTN_GATE_KEYS,
    LEGACY_MTN_GATE_KEY,
    MTN_GATE_KEYS,
    MTN_GATE_SERVER_KEYS,
    resolveGateEnabled,
    resolveGateServers,
    type GateSurface,
    type GateServers,
} from '@/lib/mtn-gate-keys'

/**
 * Only plain MTN data orders are gated.
 *
 * 'Special MTN Mashup' and 'EXPRESS MTN' also run on MTN SIMs, but they are always
 * fulfilled MANUALLY by an admin — they never go through Agent Portal, so the
 * whitelist has no bearing on whether they can be delivered. Gating them would block
 * a sale on a check that does not apply to it.
 */
const MTN_PACKAGE_NETWORKS = new Set(['MTN'])

/** How long a "not registered" answer is trusted before we ask upstream again. */
const NEGATIVE_TTL_MS = 30 * 60 * 1000

/** How long the admin settings read is memoized in-process. */
const SETTINGS_TTL_MS = 60 * 1000

/** Upstream budget on the purchase path — this sits between Pay and the payment prompt. */
const UPSTREAM_TIMEOUT_MS = 4000

/**
 * Upstream budgets on the USSD path — one per server, because they are not alike.
 *
 * This check sits inside a live keypress, and Hubtel drops the session at about 10s.
 * But USSD also fails CLOSED, so a server that misses its budget costs a sale outright.
 * A single shared 1.5s budget did exactly that: BundlePortal (Server 2) is one HTTP call
 * per number and routinely the slower of the two, so its "yes" was being thrown away
 * and callers whose numbers were registered there were refused.
 *
 * The two run in parallel and the strict path returns on the first "registered", so the
 * worst case is the larger of these, not their sum — still well inside Hubtel's window.
 */
const USSD_AGENTPORTAL_TIMEOUT_MS = 2500
const USSD_BUNDLEPORTAL_TIMEOUT_MS = 4000

/**
 * BundlePortal checks one number per call. Higher than its checker page's 5 so a
 * bulk paste stays bounded; only numbers not already known registered reach it.
 */
const BUNDLEPORTAL_CONCURRENCY = 10

/** Kuntanii (Server 3) checks up to 100 numbers per call, so one budget covers a batch. */
const USSD_KUNTANII_TIMEOUT_MS = 4000

/*
 * Which servers are asked is now an admin switch per server (Admin → Fulfillment →
 * MTN Number Registration; see MTN_GATE_SERVER_KEYS). The cost of a secondary server
 * stays the same: a number only BundlePortal or Kuntanii accepts cannot be delivered by
 * Agent Portal, so if Agent Portal is fulfilling MTN that paid order waits as pending.
 */

/** The single wait time quoted to buyers. Change it here and everywhere follows. */
export const REGISTRATION_WAIT_TEXT = 'up to 2 weeks'

/**
 * What a USSD caller hears before the line drops, for each reason we refuse.
 *
 * ASCII only and well under a 160-character screen — a non-ASCII character makes the
 * Hubtel call throw, and a long one gets truncated mid-sentence. They live here rather
 * than in the route so the two-week promise is worded from the same place as everywhere
 * else, but note they cannot interpolate REGISTRATION_WAIT_TEXT: these are read aloud
 * off a feature-phone screen and the phrasing is tuned to the character budget.
 */
export const USSD_NOT_REGISTERED_MESSAGE =
    'This MTN number is not registered for data yet. We have started registering it. This can take up to 2 weeks. Please try again after that.'

export const USSD_REGISTRATION_UNVERIFIABLE_MESSAGE =
    'We cannot verify this MTN number right now. Please try again in a few minutes or buy at arhmsgh.com.'

/** Error code every gated route returns, and every client checks for. */
export const MTN_NOT_REGISTERED = 'MTN_NOT_REGISTERED'

/** Storefront with its gate OFF: a warning the guest may proceed past (acknowledgeUnregistered). */
export const MTN_UNREGISTERED_WARNING = 'MTN_UNREGISTERED_WARNING'

export type RegistrationStatus = 'registered' | 'unregistered' | 'unknown'

export type RegistrationGateResult =
    /** Not MTN, gate off, already registered, or we could not tell — let it through. */
    | { gated: false }
    /** Confirmed not registered. Refuse unless the buyer has acknowledged the wait. */
    | { gated: true; normalizedNumber: string }

export interface BatchGateResult {
    /** Normalized numbers confirmed NOT registered. Empty means nothing to gate. */
    unregistered: string[]
    /** Per-number status, keyed by normalized number. Callers use this for UI badges. */
    statusByNumber: Map<string, RegistrationStatus>
}

/** True when a package is a plain MTN data bundle — the only kind this gate applies to. */
export function isMtnPackageNetwork(network: string | null | undefined): boolean {
    return MTN_PACKAGE_NETWORKS.has(String(network || '').trim())
}

/**
 * The 409 body. Produced by /api/shop/initialize and consumed by ShopStorefront —
 * the storefront is the only surface that returns this at all now (USSD refuses over
 * the wire with a plain message, and nothing else is gated). Kept as a shared helper
 * because the shape is a contract between a route and a client that live apart.
 *
 * `total` is unused at the single call site today; it stays for the batch framing the
 * dialog still renders ("3 of 20"), which a bulk storefront checkout would need.
 */
export function registrationRequiredBody(phoneNumbers: string[], total?: number) {
    const single = phoneNumbers.length === 1
    return {
        error: single
            ? 'This MTN number is not registered yet'
            : `${phoneNumbers.length} of these MTN numbers are not registered yet`,
        code: MTN_NOT_REGISTERED,
        registration: {
            phoneNumbers,
            phoneNumber: phoneNumbers[0],
            estimatedWait: REGISTRATION_WAIT_TEXT,
            ...(typeof total === 'number' ? { total } : {}),
        },
    }
}

// ─── Admin settings (memoized) ──────────────────────────────────────────────────

type GateSettings = Record<GateSurface, boolean> & { servers: GateServers }

let settingsCache: { value: GateSettings; expiresAt: number } | null = null

/**
 * Deliberately independent of which supplier currently fulfils MTN.
 *
 * An earlier version also required agentportal_networks.MTN === true, on the
 * reasoning that Agent Portal's whitelist is a list of numbers enabled on OUR Agent
 * Portal account — so while a different supplier (e.g. DataKazina) delivers MTN, a
 * number missing from that list may still receive data perfectly well.
 *
 * That guard was removed by explicit request: the check is now treated as a general
 * "has this MTN number ever been registered with us" signal and runs whenever the
 * admin toggle is on, whoever is fulfilling. The accepted cost is that some orders
 * the active supplier could have delivered will be held pending instead.
 *
 * If held orders start piling up on numbers that would have delivered fine, this is
 * the first thing to reconsider — not a bug.
 */
async function loadGateSettings(supabase: any): Promise<GateSettings> {
    if (settingsCache && settingsCache.expiresAt > Date.now()) return settingsCache.value

    const disabled: GateSettings = { shop: false, site: false, api: false, servers: DEFAULT_GATE_SERVERS }

    try {
        const { data, error } = await supabase
            .from('admin_settings')
            .select('key, value')
            .in('key', ALL_MTN_GATE_KEYS)
        if (error) throw error

        const raw: Record<string, unknown> = {}
        for (const row of data || []) raw[row.key] = row.value

        // Absent rows mean off. Deploying this must not change buyer-facing behaviour.
        const value: GateSettings = {
            shop: resolveGateEnabled(raw, 'shop'),
            site: resolveGateEnabled(raw, 'site'),
            api: resolveGateEnabled(raw, 'api'),
            servers: resolveGateServers(raw),
        }

        settingsCache = { value, expiresAt: Date.now() + SETTINGS_TTL_MS }
        return value
    } catch (error: any) {
        // Cannot read settings → behave as if off. Fail open, and do not cache the
        // failure: the next request should get a fresh chance to read them.
        console.error('[MtnGate] Settings read failed, gate treated as off:', error?.message)
        return disabled
    }
}

/** Test/ops hook — drops the memo so a toggle flip applies immediately. */
export function clearGateSettingsCache() {
    settingsCache = null
}

// ─── Cache reads / writes ───────────────────────────────────────────────────────

interface CachedRow {
    phone_number: string
    is_registered: boolean
    first_submitted_at: string | null
    registered_at: string | null
    last_checked_at: string
}

async function readCache(supabase: any, numbers: string[]): Promise<Map<string, CachedRow>> {
    const byNumber = new Map<string, CachedRow>()
    if (numbers.length === 0) return byNumber

    const { data, error } = await supabase
        .from('mtn_registered_numbers')
        .select('phone_number, is_registered, first_submitted_at, registered_at, last_checked_at')
        .in('phone_number', numbers)

    if (error) {
        console.error('[MtnGate] Cache read failed, falling through to upstream:', error.message)
        return byNumber
    }

    for (const row of data || []) byNumber.set(row.phone_number, row as CachedRow)
    return byNumber
}

/**
 * Persist verification results. Exported so the bulk checker page
 * (/api/mtn/check-registration) warms the same cache the purchase gate reads.
 *
 * first_submitted_at is never overwritten — it is when we first asked MTN to enable
 * the number, and "how long has this been waiting?" is measured from it.
 */
export async function recordRegistrationResults(
    supabase: any,
    results: Array<{ phoneNumber: string; isRegistered: boolean }>
): Promise<void> {
    if (results.length === 0) return

    const now = new Date().toISOString()
    const existing = await readCache(supabase, results.map(r => r.phoneNumber))

    // Every row carries the same keys — a mixed-shape payload breaks a bulk upsert.
    const rows = results.map(({ phoneNumber, isRegistered }) => {
        const prior = existing.get(phoneNumber)
        return {
            phone_number: phoneNumber,
            is_registered: isRegistered,
            first_submitted_at: isRegistered
                ? (prior?.first_submitted_at ?? null)
                : (prior?.first_submitted_at ?? now),
            // Stamped the first time we see it enabled, then left alone.
            registered_at: isRegistered ? (prior?.registered_at ?? now) : null,
            last_checked_at: now,
        }
    })

    const { error } = await supabase
        .from('mtn_registered_numbers')
        .upsert(rows, { onConflict: 'phone_number' })

    if (error) {
        // The cache is an optimization, never a source of truth. Losing a write costs
        // one extra upstream call next time — it must not fail the purchase.
        console.error('[MtnGate] Cache write failed:', error.message)
    }
}

// ─── The gate ───────────────────────────────────────────────────────────────────

/**
 * Reduce raw entries to the distinct, valid, MTN numbers worth asking about.
 *
 * Both conditions matter: the PACKAGE must be plain MTN, and the NUMBER must carry an
 * MTN prefix. A Telecel number ordered onto an MTN bundle is a mis-typed order, not an
 * unregistered one, and the whitelist has nothing to say about it.
 */
function collectCandidates(
    entries: Array<{ phoneNumber: string; packageNetwork: string }>
): Set<string> {
    const candidates = new Set<string>()
    for (const entry of entries) {
        if (!isMtnPackageNetwork(entry.packageNetwork)) continue
        const validation = validateGhanaianPhone(entry.phoneNumber)
        if (!validation.isValid || validation.network !== 'MTN') continue
        candidates.add(validation.normalizedNumber)
    }
    return candidates
}

/**
 * Cache-first status resolution for a set of already-validated numbers.
 *
 * Shared by both entry points so the caching rules, the staleness window and the
 * auto-submit side effect cannot drift between the web path and the USSD path. The
 * only things callers vary are how long they will wait on each server, and whether
 * a single "registered" is enough to stop waiting (settleOnFirstPass).
 *
 * Numbers we could not resolve come back as 'unknown'. This function does not decide
 * what that means — the caller does, and that is the whole difference between the
 * fail-open and fail-closed entry points below.
 */
interface ResolveOptions {
    /** Which servers may approve a number (the admin's switches). */
    servers: GateServers
    agentPortalMs: number
    bundlePortalMs: number
    kuntaniiMs: number
    /**
     * Return as soon as either server says every candidate is registered, instead of
     * waiting for the other one too. Only the strict path sets it — it is used for a
     * single number, where one "yes" is the whole answer.
     *
     * A "no" or a failure never ends the wait early: the other server can still turn
     * it into a pass, which is the only direction BundlePortal is allowed to move it.
     *
     * Accepted cost: when BundlePortal answers yes first, the Agent Portal result may
     * arrive after we have returned, and its cache write can be lost. The Agent Portal
     * request itself has already gone out, so MTN still receives the auto-submit.
     */
    settleOnFirstPass?: boolean
    /** Called with each server's elapsed time and outcome — strict path logging. */
    onServerResult?: (server: 'agentportal' | 'bundleportal' | 'kuntanii', ms: number, outcome: string) => void
}

async function resolveRegistrationStatuses(
    supabase: any,
    candidates: string[],
    opts: ResolveOptions
): Promise<Map<string, RegistrationStatus>> {
    const statusByNumber = new Map<string, RegistrationStatus>()
    if (candidates.length === 0) return statusByNumber
    const { servers } = opts

    // The server whose failure makes a number 'unknown' (not 'unregistered'). Agent
    // Portal when it is on — the others can only turn a refusal into a pass, as before
    // these switches existed. With it off, the next switched-on server takes its place.
    const primary: GateServer | null = servers.server1 ? 'server1' : servers.server2 ? 'server2' : servers.server3 ? 'server3' : null
    if (!primary) return statusByNumber

    // The cache holds Agent Portal's own answers, so it only counts while Server 1 is on.
    const [cached, routeSetting] = await Promise.all([
        servers.server1 ? readCache(supabase, candidates) : Promise.resolve(new Map<string, CachedRow>()),
        servers.server2 ? loadMtnRouteSetting(supabase) : Promise.resolve('auto' as const),
    ])
    const staleBefore = Date.now() - NEGATIVE_TTL_MS
    const needsUpstream: string[] = []

    for (const number of candidates) {
        if (!servers.server1) continue
        const row = cached.get(number)
        if (row?.is_registered) {
            // A number does not become un-registered. Positive results are permanent.
            statusByNumber.set(number, 'registered')
        } else if (row && new Date(row.last_checked_at).getTime() > staleBefore) {
            statusByNumber.set(number, 'unregistered')
        } else {
            needsUpstream.push(number)
        }
    }

    // Servers 2 and 3 are asked about every number not already known registered —
    // including cached negatives, since their answers are never cached — alongside
    // Agent Portal rather than after it, so the wait is the slowest, not the sum.
    const notYetRegistered = candidates.filter(n => statusByNumber.get(n) !== 'registered')
    const needsBundlePortal = servers.server2 ? notYetRegistered : []
    const needsKuntanii = servers.server3 ? notYetRegistered : []
    if (needsUpstream.length === 0 && needsBundlePortal.length === 0 && needsKuntanii.length === 0) return statusByNumber

    const allRegistered = () => candidates.every(n => statusByNumber.get(n) === 'registered')
    let signalPass: () => void = () => {}
    const firstPass = new Promise<void>(resolve => { signalPass = resolve })
    const afterAnswer = () => { if (opts.settleOnFirstPass && allRegistered()) signalPass() }

    // How a secondary server's answer is applied: a yes always passes; a no or a
    // failure only sets the status when that server is the primary one.
    const applySecondary = (server: GateServer, asked: string[], allowed: Set<string>, failed: Set<string>) => {
        for (const number of asked) {
            if (allowed.has(number)) statusByNumber.set(number, 'registered')
            else if (server === primary && statusByNumber.get(number) !== 'registered') {
                statusByNumber.set(number, failed.has(number) ? 'unknown' : 'unregistered')
            }
        }
    }

    // Each server's answer is applied the moment it lands, so whichever is faster can
    // settle a settleOnFirstPass caller without waiting on the others.
    const agentPortalDone = needsUpstream.length === 0 ? Promise.resolve() : (async () => {
        const started = Date.now()
        const { success, allowed, error } = await verifyMtnWhitelist(needsUpstream, { timeoutMs: opts.agentPortalMs })
            .catch((err: any) => ({ success: false, allowed: new Set<string>(), error: err?.message }))

        if (!success) {
            console.error('[MtnGate] Verify failed for', needsUpstream.length, 'number(s):', error)
            opts.onServerResult?.('agentportal', Date.now() - started, `failed: ${error}`)
            // Never downgrade: another server may already have passed this number.
            for (const number of needsUpstream) {
                if (statusByNumber.get(number) !== 'registered') statusByNumber.set(number, 'unknown')
            }
            return
        }

        const results = needsUpstream.map(number => ({
            phoneNumber: number,
            isRegistered: allowed.has(number),
        }))
        for (const { phoneNumber, isRegistered } of results) {
            if (isRegistered) statusByNumber.set(phoneNumber, 'registered')
            else if (statusByNumber.get(phoneNumber) !== 'registered') statusByNumber.set(phoneNumber, 'unregistered')
        }
        opts.onServerResult?.('agentportal', Date.now() - started,
            results.every(r => r.isRegistered) ? 'registered' : 'unregistered')
        afterAnswer()
        // The cache records Agent Portal's own answer — not the merged one — because
        // its positives mean "Agent Portal enabled".
        await recordRegistrationResults(supabase, results)
    })()

    // BundlePortal checks the routes the admin's MTN route setting names: all three
    // (MTN 3, MTN 2, MTN) on Auto, otherwise only the picked one.
    const bundlePortalDone = needsBundlePortal.length === 0 ? Promise.resolve() : (async () => {
        const started = Date.now()
        const result = await verifyBundlePortalNumbers(
            needsBundlePortal, BUNDLEPORTAL_CONCURRENCY, { timeoutMs: opts.bundlePortalMs, routes: routesToVerify(routeSetting) }
        ).catch((error: any) => ({ success: false, allowed: new Set<string>(), failed: new Set(needsBundlePortal), error: error?.message }))

        if (!result.success) {
            console.error('[MtnGate] BundlePortal verify failed:', result.error)
        }
        applySecondary('server2', needsBundlePortal, result.allowed,
            result.success ? (result.failed ?? new Set<string>()) : new Set(needsBundlePortal))
        opts.onServerResult?.('bundleportal', Date.now() - started, !result.success
            ? `failed: ${result.error}`
            : (result.allowed.size === needsBundlePortal.length ? 'registered' : 'unregistered'))
        afterAnswer()
    })()

    // Kuntanii (Server 3): check only, never cached. Its client has no per-call budget,
    // so the gate's own timeout is enforced here; a late answer counts as a failure.
    const kuntaniiDone = needsKuntanii.length === 0 ? Promise.resolve() : (async () => {
        const started = Date.now()
        let timer: ReturnType<typeof setTimeout> | undefined
        const timeout = new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), opts.kuntaniiMs) })
        const result = await Promise.race([
            verifyKuntaniiNumbers(needsKuntanii).catch((error: any) => ({ success: false, allowed: new Set<string>(), failed: new Set(needsKuntanii), error: error?.message })),
            timeout,
        ]).finally(() => clearTimeout(timer))
        const answered = result ?? { success: false, allowed: new Set<string>(), failed: new Set(needsKuntanii), error: `timed out after ${opts.kuntaniiMs}ms` }

        if (!answered.success) {
            console.error('[MtnGate] Kuntanii verify failed:', answered.error)
        }
        applySecondary('server3', needsKuntanii, answered.allowed,
            answered.success ? answered.failed : new Set(needsKuntanii))
        opts.onServerResult?.('kuntanii', Date.now() - started, !answered.success
            ? `failed: ${answered.error}`
            : (answered.allowed.size === needsKuntanii.length ? 'registered' : 'unregistered'))
        afterAnswer()
    })()

    // Caught here, not left to the race: after an early return the losing server's
    // promise is unobserved, and an unhandled rejection would crash the instance.
    const settled = Promise.all([agentPortalDone, bundlePortalDone, kuntaniiDone].map(p =>
        p.catch((error: any) => console.error('[MtnGate] Server check threw:', error?.message))))
    await Promise.race([firstPass, settled])
    return statusByNumber
}

/**
 * Batch form. One upstream round-trip for the whole set, however many numbers.
 * `entries` are raw phone strings paired with the package network they were ordered for.
 *
 * Fails OPEN: an 'unknown' never lands in `unregistered`, so a supplier outage lets the
 * order through as pending rather than stopping the sale.
 */
export async function checkMtnRegistrationBatch(
    supabase: any,
    entries: Array<{ phoneNumber: string; packageNetwork: string }>,
    surface: GateSurface
): Promise<BatchGateResult> {
    const settings = await loadGateSettings(supabase)
    if (!settings[surface]) return { unregistered: [], statusByNumber: new Map() }

    return runRegistrationCheck(supabase, entries, settings.servers)
}

/** True when the admin toggle for `surface` is on, i.e. unregistered numbers are refused. */
export async function isMtnGateEnabled(supabase: any, surface: GateSurface): Promise<boolean> {
    const settings = await loadGateSettings(supabase)
    return settings[surface]
}

/**
 * Same check, ignoring the toggle. Used by the storefront when its gate is OFF: the sale
 * is not refused, but the guest is warned ("Heads up") and must choose to proceed.
 * Fails open like the gated form — an 'unknown' never warns.
 */
export async function checkMtnRegistrationAdvisory(
    supabase: any,
    rawPhone: string,
    packageNetwork: string
): Promise<RegistrationGateResult> {
    const { servers } = await loadGateSettings(supabase)
    const { unregistered } = await runRegistrationCheck(supabase, [{ phoneNumber: rawPhone, packageNetwork }], servers)
    if (unregistered.length === 0) return { gated: false }
    return { gated: true, normalizedNumber: unregistered[0] }
}

async function runRegistrationCheck(
    supabase: any,
    entries: Array<{ phoneNumber: string; packageNetwork: string }>,
    servers: GateServers
): Promise<BatchGateResult> {
    const empty: BatchGateResult = { unregistered: [], statusByNumber: new Map() }

    const candidates = collectCandidates(entries)
    if (candidates.size === 0) return empty

    const statusByNumber = await resolveRegistrationStatuses(
        supabase,
        Array.from(candidates),
        { servers, agentPortalMs: UPSTREAM_TIMEOUT_MS, bundlePortalMs: UPSTREAM_TIMEOUT_MS, kuntaniiMs: UPSTREAM_TIMEOUT_MS }
    )

    const unregistered = Array.from(statusByNumber.entries())
        .filter(([, status]) => status === 'unregistered')
        .map(([number]) => number)

    if (unregistered.length > 0) {
        console.log('[MtnGate] Gating', unregistered.length, 'unregistered number(s), e.g.',
            redactIdentifier(unregistered[0]))
    }

    return { unregistered, statusByNumber }
}

/**
 * Single-number form. Call this straight after phone + package validation and
 * BEFORE any wallet deduction or payment prompt.
 */
export async function checkMtnRegistration(
    supabase: any,
    rawPhone: string,
    packageNetwork: string,
    surface: GateSurface
): Promise<RegistrationGateResult> {
    const { unregistered } = await checkMtnRegistrationBatch(supabase, [
        { phoneNumber: rawPhone, packageNetwork },
    ], surface)

    if (unregistered.length === 0) return { gated: false }
    return { gated: true, normalizedNumber: unregistered[0] }
}

export type StrictGateResult =
    | { blocked: false }
    | { blocked: true; reason: 'unregistered' | 'unverifiable' }

/**
 * USSD form. The one place this gate fails CLOSED.
 *
 * Everywhere else an unanswerable check lets the sale through (invariant 2 in the
 * header). USSD is the deliberate exception, and the reason is that USSD has none of
 * the recovery paths the web has. There is no dialog to warn in, no email or order page
 * to explain a held order through, and once the line drops we cannot reach the caller
 * again. Money taken over USSD for data we cannot deliver is money we have to find and
 * refund by hand. So an order we could not verify is one we do not take money for.
 *
 * Every switched-on server is asked (Server 1 = Agent Portal, Server 2 = BundlePortal,
 * Server 3 = Kuntanii), each on its own budget, and the first "registered" settles it. The cost is real and worth
 * stating: while BOTH are down or unconfigured, every MTN USSD data sale stops. That is
 * the accepted trade, not an oversight.
 *
 * `enabled` is passed in rather than read here on purpose — the route resolves it with
 * resolveGateEnabled(raw, 'site'), USSD being part of the main site. /api/hubtel/interact already
 * batches every admin_settings key it needs into a single round trip, because on that
 * route a millisecond costs a sale — adding a second lookup inside a keypress would
 * undo the thing that route is built around.
 */
export async function checkMtnRegistrationStrict(
    supabase: any,
    rawPhone: string,
    packageNetwork: string,
    opts: { enabled: boolean; timeoutMs?: number; servers?: GateServers }
): Promise<StrictGateResult> {
    if (!opts.enabled) return { blocked: false }

    // Every server switched off: nothing could approve a number, so refusing would stop
    // every MTN USSD data sale. Treat it as the gate being off instead.
    const servers = opts.servers ?? DEFAULT_GATE_SERVERS
    if (!servers.server1 && !servers.server2 && !servers.server3) {
        console.warn("[MtnGate] USSD check skipped - every server is switched off")
        return { blocked: false }
    }

    // Not a plain MTN bundle, or not an MTN number: the whitelist has no bearing on
    // this sale, so refusing it would block on a check that does not apply.
    const candidates = collectCandidates([{ phoneNumber: rawPhone, packageNetwork }])
    if (candidates.size === 0) return { blocked: false }

    const [number] = Array.from(candidates)
    const timings: string[] = []
    const statusByNumber = await resolveRegistrationStatuses(supabase, [number], {
        // An explicit override applies to every server, as the single budget used to.
        servers,
        agentPortalMs: opts.timeoutMs ?? USSD_AGENTPORTAL_TIMEOUT_MS,
        kuntaniiMs: opts.timeoutMs ?? USSD_KUNTANII_TIMEOUT_MS,
        bundlePortalMs: opts.timeoutMs ?? USSD_BUNDLEPORTAL_TIMEOUT_MS,
        settleOnFirstPass: true,
        onServerResult: (server, ms, outcome) => timings.push(`${server}=${outcome} ${ms}ms`),
    })

    // What each server said and how long it took, so the two budgets can be tuned from
    // production logs. A server missing from the list had not answered when we returned.
    const timing = timings.join(', ') || 'cache'
    const status = statusByNumber.get(number)
    if (status === 'registered') {
        console.log('[MtnGate] USSD passed', redactIdentifier(number), '-', timing)
        return { blocked: false }
    }

    // 'unregistered', 'unknown', or missing entirely all refuse. The last case should
    // be unreachable, but defaulting it to "allow" would be the one bug in here that
    // silently reopens the door this function exists to shut.
    const reason = status === 'unregistered' ? 'unregistered' : 'unverifiable'
    console.log('[MtnGate] USSD refusing', redactIdentifier(number), '-', reason, '-', timing)
    return { blocked: true, reason }
}

// ─── Developer API check ────────────────────────────────────────────────────────

export type ApiMtnCheckStatus = 'registered' | 'not_registered' | 'unknown' | 'not_mtn' | 'invalid'

export interface ApiMtnCheckItem {
    input: string
    /** 10-digit local form (0XXXXXXXXX), as the purchase endpoints normalise it. */
    number: string | null
    status: ApiMtnCheckStatus
    /** What a data purchase to this number would do right now. */
    can_buy: boolean
}

/**
 * The check behind POST /api/v2/mtn/check. It runs the purchase gate's own resolver
 * (cache first, then Agent Portal and BundlePortal in parallel), so its answer cannot
 * drift from what /api/v2/data/purchase does with the same number a moment later.
 *
 * Ignores the gate switch for the lookup itself, but reports it: `can_buy` is false
 * only for a malformed number, or a confirmed-unregistered one while the "API Users"
 * switch is on. 'unknown' (neither server answered in time) is let through by the
 * gate, which fails open, so it reads can_buy true here too.
 *
 * Asking Agent Portal about an unregistered number also submits it to MTN, exactly
 * as the purchase path does.
 */
export async function checkMtnNumbersForApi(
    supabase: any,
    rawNumbers: string[]
): Promise<{ items: ApiMtnCheckItem[]; gateOn: boolean }> {
    const settings = await loadGateSettings(supabase)
    const gateOn = settings.api

    const parsed = rawNumbers.map(input => ({ input, v: validateGhanaianPhone(String(input ?? '')) }))
    const mtn = Array.from(new Set(
        parsed.filter(p => p.v.isValid && p.v.network === 'MTN').map(p => p.v.normalizedNumber)
    ))

    const statusByNumber = mtn.length > 0
        ? await resolveRegistrationStatuses(supabase, mtn, {
            servers: settings.servers,
            kuntaniiMs: UPSTREAM_TIMEOUT_MS,
            agentPortalMs: UPSTREAM_TIMEOUT_MS,
            bundlePortalMs: UPSTREAM_TIMEOUT_MS,
        })
        : new Map<string, RegistrationStatus>()

    const items = parsed.map(({ input, v }): ApiMtnCheckItem => {
        if (!v.isValid) return { input, number: null, status: 'invalid', can_buy: false }
        if (v.network !== 'MTN') return { input, number: v.normalizedNumber, status: 'not_mtn', can_buy: true }
        const s = statusByNumber.get(v.normalizedNumber) ?? 'unknown'
        if (s === 'registered') return { input, number: v.normalizedNumber, status: 'registered', can_buy: true }
        if (s === 'unregistered') return { input, number: v.normalizedNumber, status: 'not_registered', can_buy: !gateOn }
        return { input, number: v.normalizedNumber, status: 'unknown', can_buy: true }
    })

    return { items, gateOn }
}
