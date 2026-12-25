import type { Metadata } from 'next'
import Link from 'next/link'
import { getPublicConfig } from '@/lib/public-config'
import { LegalPage, whatsappLink } from '@/components/legal/LegalPage'

export const metadata: Metadata = {
    title: 'Delete your account | ARHMS TECHNOLOGIES',
    description: 'How to delete your ARHMS account and what happens to your data.',
}

export default async function AccountDeletionPage() {
    const { whatsappAdminNumber } = await getPublicConfig()
    const wa = whatsappLink(whatsappAdminNumber)
    const waRequest = wa
        ? `${wa}?text=${encodeURIComponent('Hello ARHMS, please delete my account. My account email/phone is: ')}`
        : null

    return (
        <LegalPage title="Delete your ARHMS account" updated="25 December 2026">
            <p>You can delete your ARHMS TECHNOLOGIES account yourself in the app, or ask us to do it for you.</p>

            <h2>Delete it in the app</h2>
            <ol>
                <li>Sign in to the ARHMS app or <Link href="/auth/login">arhmsgh.com</Link>.</li>
                <li>Open <strong>Profile</strong> (<Link href="/dashboard/profile">/dashboard/profile</Link>).</li>
                <li>Scroll to <strong>Danger Zone</strong> and tap <strong>Delete Account</strong>.</li>
                <li>Tap <strong>Send confirmation code</strong>, enter the code we email you, then tap <strong>Delete My Account</strong>.</li>
            </ol>

            <h2>Ask us to delete it</h2>
            <p>
                Can&apos;t sign in? {waRequest
                    ? <>Send us a <a href={waRequest}>WhatsApp message</a></>
                    : 'Contact our support team'}{' '}
                with the email address or phone number on the account. We will confirm it is your account and delete it
                within 7 days.
            </p>

            <h2>What is deleted</h2>
            <ul>
                <li>Your sign-in, profile (name, email, phone number) and settings.</li>
                <li>Your wallet. <strong>Any balance left is lost</strong>, so use it up first.</li>
                <li>Your shop, if you have one, and your saved customers and sub-agent links.</li>
                <li>Your order and transaction history on ARHMS.</li>
            </ul>

            <h2>What may be kept</h2>
            <p>
                Payment records held by our payment partners (such as Paystack, Hubtel and Moolre) are kept by them as
                the law requires.
            </p>
        </LegalPage>
    )
}
