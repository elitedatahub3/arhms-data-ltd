import type { Metadata } from 'next'
import Link from 'next/link'
import { getPublicConfig } from '@/lib/public-config'
import { LegalPage, whatsappLink } from '@/components/legal/LegalPage'

export const metadata: Metadata = {
    title: 'Privacy Policy | ARHMS TECHNOLOGIES',
    description: 'How ARHMS TECHNOLOGIES collects, uses and protects your information.',
}

export default async function PrivacyPage() {
    const { whatsappAdminNumber } = await getPublicConfig()
    const wa = whatsappLink(whatsappAdminNumber)

    return (
        <LegalPage title="Privacy Policy" updated="25 December 2026">
            <p>
                ARHMS TECHNOLOGIES (&ldquo;ARHMS&rdquo;, &ldquo;we&rdquo;) runs arhmsgh.com and the ARHMS app. We sell
                mobile data, airtime, bill payments and result checkers in Ghana, and let resellers run their own
                shops. This policy explains what we collect, why, and the choices you have.
            </p>

            <h2>What we collect</h2>
            <ul>
                <li><strong>Account details:</strong> your name, email address, phone number and password (stored only as a secure hash). If you sign in with Google, we receive your name and email from Google.</li>
                <li><strong>Orders and payments:</strong> the numbers you send data or airtime to, meter or smartcard numbers for bills, amounts, and the status of each order and wallet transaction.</li>
                <li><strong>Mobile Money details:</strong> the MoMo number and network you pay with. Card and MoMo payments are processed by our payment partners; we never see or store your MoMo PIN.</li>
                <li><strong>Shop details</strong> (resellers only): shop name, prices, customer phone numbers you save, and sub-agent information.</li>
                <li><strong>AFA and result checker orders:</strong> the details you enter for the registration or checker you buy.</li>
                <li><strong>Device and usage data:</strong> IP address, browser type and basic logs used to keep the service secure and working, and a push-notification token if you allow notifications.</li>
                <li><strong>Support messages:</strong> what you send us, including chats with the in-app assistant.</li>
            </ul>

            <h2>How we use it</h2>
            <ul>
                <li>To create your account, process your orders, and deliver the data, airtime or bill payment you bought.</li>
                <li>To run your wallet, refunds and shop profits.</li>
                <li>To send you order confirmations, receipts and important account messages by SMS, email or push notification.</li>
                <li>To prevent fraud and abuse, and to meet legal obligations.</li>
                <li>To answer support requests and improve the service.</li>
            </ul>
            <p>We do not sell your personal information, and we do not show third-party ads.</p>

            <h2>Who we share it with</h2>
            <p>Only with the partners needed to provide the service, and only what they need:</p>
            <ul>
                <li>Payment processors (such as Paystack, Hubtel and Moolre) to take Mobile Money and card payments.</li>
                <li>Data, airtime and bill suppliers, who receive the recipient number or account number and the bundle or amount.</li>
                <li>SMS and notification providers, to send you messages.</li>
                <li>Hosting and database providers that store our data securely.</li>
                <li>An AI provider that powers the in-app assistant, which receives the messages you type to it.</li>
                <li>Authorities, where the law requires it.</li>
            </ul>

            <h2>How long we keep it</h2>
            <p>
                We keep your information while your account is open. When you delete your account, we delete your
                sign-in and profile. Records our payment partners hold are kept by them under their own policies and
                the law.
            </p>

            <h2>Your choices</h2>
            <ul>
                <li>You can view and update your profile in the app at any time.</li>
                <li>You can turn notifications off in your phone or browser settings.</li>
                <li>You can delete your account. See <Link href="/account-deletion">how to delete your account</Link>.</li>
            </ul>

            <h2>Security</h2>
            <p>
                We use encrypted connections (HTTPS), hashed passwords and access controls to protect your data. No
                system is perfectly secure, so please keep your password private.
            </p>

            <h2>Children</h2>
            <p>ARHMS is meant for adults. We do not knowingly create accounts for children under 18.</p>

            <h2>Changes</h2>
            <p>If we change this policy, we will update the date above and, for big changes, tell you in the app.</p>

            <h2>Contact us</h2>
            <p>
                Questions about your privacy? {wa ? <>Message us on <a href={wa}>WhatsApp</a>, or contact</> : 'Contact'}{' '}
                support from inside the app.
            </p>
        </LegalPage>
    )
}
