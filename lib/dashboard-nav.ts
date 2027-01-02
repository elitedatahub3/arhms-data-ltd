import {
    LayoutDashboard,
    Settings,
    Tag,
    ShoppingCart,
    ClipboardList,
    Smartphone,
    Sparkles,
    Banknote,
    Receipt,
    Crown,
    MessageSquare,
    Wifi,
    BadgeCheck,
    TicketPercent,
    type LucideIcon,
} from 'lucide-react'

export interface NavItem {
    href: string
    label: string
    icon: LucideIcon
}

/**
 * Shop section links. Shared by the desktop sidebar and the mobile bottom nav's
 * Shop sub-menu so the two surfaces cannot drift apart.
 */
export const shopNavItems: NavItem[] = [
    { href: '/dashboard/shop', label: 'Overview', icon: LayoutDashboard },
    { href: '/dashboard/shop/setup', label: 'Shop Setup', icon: Settings },
    { href: '/dashboard/shop/pricing', label: 'Pricing', icon: Tag },
    { href: '/dashboard/shop/orders', label: 'Orders', icon: ShoppingCart },
    { href: '/dashboard/shop/afa-orders', label: 'AFA Orders', icon: BadgeCheck },
    { href: '/dashboard/shop/promos', label: 'Promo Codes', icon: TicketPercent },
    { href: '/dashboard/shop/utilities', label: 'Bill Payments', icon: Receipt },
    { href: '/dashboard/shop/bundles', label: 'Standard Bundles', icon: Wifi },
    { href: '/dashboard/shop/ussd', label: 'USSD Code', icon: Smartphone },
    { href: '/dashboard/shop/sms', label: 'Customer SMS', icon: MessageSquare },
    { href: '/dashboard/shop/ai', label: 'Shop AI', icon: Sparkles },
    { href: '/dashboard/shop/withdraw', label: 'Withdraw', icon: Banknote },
]

/**
 * My Shop links for a sub-agent. A sub-agent's storefront lives under
 * /dashboard/sub/* (owner-approved withdrawals, upline-resolved pricing floor)
 * rather than the shop-owner model behind `shopNavItems`, so most hrefs differ.
 * Shop Setup is the exception: the shared /dashboard/shop/setup editor serves
 * subs too (the sub shop page already links to it). There is no Withdraw page
 * here; withdrawals are requested from the sub's own dashboard home
 * (/dashboard/sub). Shop AI is shared too: a sub's storefront is a shop_profiles row it owns.
 */
export const subShopNavItems: NavItem[] = [
    { href: '/dashboard/sub/shop', label: 'Overview', icon: LayoutDashboard },
    { href: '/dashboard/shop/setup', label: 'Shop Setup', icon: Settings },
    { href: '/dashboard/sub', label: 'Earnings & Withdraw', icon: Banknote },
    { href: '/dashboard/sub/pricing', label: 'Pricing', icon: Tag },
    { href: '/dashboard/sub/storefront-orders', label: 'Store Orders', icon: ClipboardList },
    // Shared with owners: /api/shop/afa/orders resolves the caller's own shop_profiles row.
    { href: '/dashboard/shop/afa-orders', label: 'AFA Orders', icon: BadgeCheck },
    // Shared with owners: /api/shop/promos resolves the caller's own shop_profiles row.
    { href: '/dashboard/shop/promos', label: 'Promo Codes', icon: TicketPercent },
    // Storefront bill margin. Paying a bill yourself is the shared /dashboard/utilities page.
    { href: '/dashboard/sub/utilities', label: 'Bill Payments', icon: Receipt },
    // Shared with owners: /api/shop/bundle-pricing resolves the caller's own shop_profiles row.
    { href: '/dashboard/shop/bundles', label: 'Standard Bundles', icon: Wifi },
    { href: '/dashboard/sub/ussd', label: 'USSD Code', icon: Smartphone },
    { href: '/dashboard/sub/sms', label: 'Customer SMS', icon: MessageSquare },
    { href: '/dashboard/shop/ai', label: 'Shop AI', icon: Sparkles },
    { href: '/dashboard/sub/sub-agents', label: 'My Sub-Agents', icon: Crown },
]
