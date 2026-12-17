import { NextRequest, NextResponse } from 'next/server'
import { runBundleSweep } from '@/lib/bundle-sweep'
import { retryUncreditedBundleCommissions } from '@/lib/commission-earning'

/**
 * Reconciles KingFlexy Standard Bundle orders ONLY (bundle_orders.provider = 'kingflexy').
 * The other provider has its own job, so no order is asked about twice — see
 * lib/bundle-sweep.ts.
 *
 * Schedule on cron-job.org every 2 minutes: GET https://arhmsgh.com/api/cron/sync-kingflexy-bundles
 * (apex, not www) with `Authorization: Bearer $CRON_SECRET`.
 *
 * Not gated on CRON_JOBS_ENABLED: it settles money that has already moved.
 */
export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function GET(request: NextRequest) {
    if (request.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    try {
        const results = await runBundleSweep('kingflexy')
        // Commission API partners' bundle earnings a settle could not pay at the time.
        const commissionRetried = await retryUncreditedBundleCommissions()
        return NextResponse.json({ success: true, ...results, commissionRetried })
    } catch (err: any) {
        console.error('[CronKfBundles] Unexpected error:', err)
        return NextResponse.json({ error: String(err?.message || err) }, { status: 500 })
    }
}
