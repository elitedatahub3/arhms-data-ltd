import { NextResponse } from 'next/server'

/**
 * Digital Asset Links for the ARHMS Android app (a Trusted Web Activity).
 *
 * Android fetches https://arhmsgh.com/.well-known/assetlinks.json and checks that
 * the app's signing key is listed here. If it is, the app shows the site
 * full-screen; if not, Chrome shows its URL bar on top of the app.
 *
 * Fingerprints come from env so a key change needs no code change:
 *   TWA_PACKAGE_NAME          default com.arhmsgh.app
 *   TWA_SHA256_FINGERPRINTS   comma-separated SHA-256 fingerprints
 *                             (AA:BB:...), the upload key AND the Play App
 *                             Signing key from Play Console → App integrity.
 *
 * The middleware matcher skips /.well-known/, so this is never redirected.
 */
export const dynamic = 'force-dynamic'

export function GET() {
    const packageName = process.env.TWA_PACKAGE_NAME?.trim() || 'com.arhmsgh.app'
    const fingerprints = (process.env.TWA_SHA256_FINGERPRINTS || '')
        .split(',')
        .map(f => f.trim().toUpperCase())
        .filter(f => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(f))

    const body = fingerprints.length === 0 ? [] : [
        {
            relation: ['delegate_permission/common.handle_all_urls'],
            target: {
                namespace: 'android_app',
                package_name: packageName,
                sha256_cert_fingerprints: fingerprints,
            },
        },
    ]

    return NextResponse.json(body, {
        headers: {
            'Cache-Control': 'public, max-age=300, s-maxage=3600',
        },
    })
}
