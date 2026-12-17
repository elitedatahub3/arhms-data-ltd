import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { createRouteHandlerClient } from '@/lib/supabase-server'

export const dynamic = 'force-dynamic'

// A shop owner's own "Christmas decorations on my storefront" switch
// (shop_profiles.christmas_decor, migration 20261216000000).
//
// Kept apart from /api/shop/profile on purpose. That route writes the whole
// profile, so adding this column there would make every shop save fail on a
// database where the migration has not run yet. Here a missing column only
// makes this one switch report itself unavailable.

function admin() {
    return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
}

async function currentUserId(): Promise<string | null> {
    const supabase = await createRouteHandlerClient()
    const { data: { user }, error } = await supabase.auth.getUser()
    return error || !user ? null : user.id
}

/** 42703 = undefined_column: the migration has not been run. */
function isMissingColumn(error: { code?: string } | null) {
    return error?.code === '42703'
}

export async function GET() {
    const userId = await currentUserId()
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const db = admin() as any
    const [{ data: setting }, { data: shop, error }] = await Promise.all([
        db.from('admin_settings').select('value').eq('key', 'christmas_theme_enabled').maybeSingle(),
        db.from('shop_profiles').select('id, christmas_decor').eq('owner_id', userId).maybeSingle(),
    ])

    const themeOn = setting?.value === 'true'
    if (isMissingColumn(error)) {
        return NextResponse.json({ themeOn, available: false, hasShop: true, enabled: true })
    }
    if (error) {
        console.error('[ChristmasDecor] GET error:', error)
        return NextResponse.json({ error: 'Could not load the setting' }, { status: 503 })
    }

    return NextResponse.json({
        themeOn,
        available: true,
        hasShop: !!shop,
        enabled: shop ? shop.christmas_decor !== false : true,
    }, { headers: { 'Cache-Control': 'no-store' } })
}

export async function POST(request: NextRequest) {
    const userId = await currentUserId()
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const body = await request.json().catch(() => null)
    if (typeof body?.enabled !== 'boolean') {
        return NextResponse.json({ error: 'enabled must be true or false' }, { status: 400 })
    }

    const { data, error } = await (admin() as any)
        .from('shop_profiles')
        .update({ christmas_decor: body.enabled })
        .eq('owner_id', userId)
        .select('id')

    if (isMissingColumn(error)) {
        return NextResponse.json({ error: 'This setting is not available yet' }, { status: 503 })
    }
    if (error) {
        console.error('[ChristmasDecor] POST error:', error)
        return NextResponse.json({ error: 'Could not save the setting' }, { status: 500 })
    }
    if (!data?.length) {
        return NextResponse.json({ error: 'You do not have a shop yet' }, { status: 404 })
    }

    return NextResponse.json({ success: true, enabled: body.enabled })
}
