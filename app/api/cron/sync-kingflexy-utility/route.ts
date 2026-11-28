import { NextRequest, NextResponse } from 'next/server'
import { runUtilitySweep } from '@/lib/utility-sweep'

/**
 * Reconciles KingFlexy utility-bill orders ONLY. The other provider has its own job, so
 * no order is asked about twice — see lib/utility-sweep.ts.
 *
 * Schedule on cron-job.org every 2 minutes: GET https://arhmsgh.com/api/cron/sync-kingflexy-utility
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
        const results = await runUtilitySweep('kingflexy')
        return NextResponse.json({ success: true, ...results })
    } catch (err: any) {
        console.error('[CronKfUtility] Unexpected error:', err)
        return NextResponse.json({ error: String(err?.message || err) }, { status: 500 })
    }
}
