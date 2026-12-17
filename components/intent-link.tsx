'use client'

import { forwardRef, useState, type ComponentProps } from 'react'
import Link from 'next/link'
import { beginNav } from '@/lib/nav-pending'

/**
 * next/link that prefetches only once someone is about to use it.
 *
 * Plain <Link> prefetches every link on screen. Our pages are all dynamic, so each of
 * those is a billed middleware run and function call for a page most people never open,
 * and the sidebar alone has over a dozen. Waiting for hover, touch or focus keeps the
 * head start on a real tap without paying for the rest.
 *
 * It also announces the tap (lib/nav-pending), so the dashboard can react before the
 * server does. Done here, after the caller's own onClick, so a tap that the page
 * cancelled is never announced.
 */
const IntentLink = forwardRef<HTMLAnchorElement, Omit<ComponentProps<typeof Link>, 'prefetch' | 'ref'>>(
    function IntentLink({ onMouseEnter, onTouchStart, onFocus, onClick, ...props }, ref) {
        const [intent, setIntent] = useState(false)
        return (
            <Link
                {...props}
                ref={ref}
                prefetch={intent ? null : false}
                onMouseEnter={e => { setIntent(true); onMouseEnter?.(e) }}
                onTouchStart={e => { setIntent(true); onTouchStart?.(e) }}
                onFocus={e => { setIntent(true); onFocus?.(e) }}
                onClick={e => {
                    onClick?.(e)
                    const newTab = e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || (props.target && props.target !== '_self')
                    if (!e.defaultPrevented && !newTab) beginNav(e.currentTarget.href)
                }}
            />
        )
    }
)

export default IntentLink
