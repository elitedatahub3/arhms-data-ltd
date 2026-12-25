import type { Metadata } from 'next'
import Link from 'next/link'
import { getPublicConfig } from '@/lib/public-config'
import { LegalPage, whatsappLink } from '@/components/legal/LegalPage'

export const metadata: Metadata = {
    title: 'Terms of Service | ARHMS TECHNOLOGIES',
    description: 'The terms for using arhmsgh.com and the ARHMS app.',
}

export default async function TermsPage() {
    const { whatsappAdminNumber } = await getPublicConfig()
    const wa = whatsappLink(whatsappAdminNumber)

    return (
        <LegalPage title="Terms of Service" updated="25 December 2026">
            <p>
                These terms apply when you use arhmsgh.com, the ARHMS app, or an ARHMS shop. By creating an account or
                placing an order you agree to them.
            </p>

            <h2>Your account</h2>
            <ul>
                <li>You must be 18 or older and give true details.</li>
                <li>You are responsible for everything done with your account. Keep your password private.</li>
                <li>We may suspend accounts used for fraud, abuse or anything unlawful.</li>
            </ul>

            <h2>Orders</h2>
            <ul>
                <li>Check the recipient number, network and bundle before you pay. We cannot reverse data or airtime sent to a wrong number you entered.</li>
                <li>Most orders are delivered within minutes, but delivery depends on the networks and our suppliers and can sometimes take longer.</li>
                <li>If an order fails, we refund the amount to your ARHMS wallet (or to the payer, for guest shop orders), as shown on the order.</li>
                <li>Prices can change. The price shown when you pay is the price you pay.</li>
            </ul>

            <h2>Wallet</h2>
            <ul>
                <li>Your wallet holds money you load by Mobile Money or card, for buying on ARHMS. It is not a bank account and earns no interest.</li>
                <li>Top-ups are credited once our payment partner confirms the payment.</li>
                <li>Use up your wallet balance before deleting your account; any balance left is lost when the account is deleted.</li>
            </ul>

            <h2>Shops and resellers</h2>
            <ul>
                <li>Shop owners set their own selling prices and earn the difference, as shown in the shop dashboard.</li>
                <li>Shop owners are responsible for how they advertise and for dealing honestly with their customers.</li>
                <li>We may pause or close a shop that misleads customers or breaks these terms.</li>
            </ul>

            <h2>Our liability</h2>
            <p>
                We work hard to keep ARHMS running, but we provide it &ldquo;as is&rdquo;. We are not liable for losses
                caused by network outages, supplier delays, or wrong details you entered, beyond refunding orders that
                were not delivered.
            </p>

            <h2>Privacy</h2>
            <p>How we handle your information is explained in our <Link href="/privacy">Privacy Policy</Link>.</p>

            <h2>Changes</h2>
            <p>We may update these terms. The date above shows the latest version; continuing to use ARHMS means you accept it.</p>

            <h2>Contact</h2>
            <p>
                {wa ? <>Message us on <a href={wa}>WhatsApp</a>, or contact</> : 'Contact'} support from inside the app.
                These terms are governed by the laws of Ghana.
            </p>
        </LegalPage>
    )
}
