'use client'

import { forwardRef, useState, type ComponentProps } from 'react'
import Link from 'next/link'

/**
 * next/link that prefetches only once someone is about to use it.
 *
 * Plain <Link> prefetches every link on screen. Our pages are all dynamic, so each of
 * those is a billed middleware run and function call for a page most people never open,
 * and the sidebar alone has over a dozen. Waiting for hover, touch or focus keeps the
 * head start on a real tap without paying for the rest.
 */
const IntentLink = forwardRef<HTMLAnchorElement, Omit<ComponentProps<typeof Link>, 'prefetch' | 'ref'>>(
    function IntentLink({ onMouseEnter, onTouchStart, onFocus, ...props }, ref) {
        const [intent, setIntent] = useState(false)
        return (
            <Link
                {...props}
                ref={ref}
                prefetch={intent ? null : false}
                onMouseEnter={e => { setIntent(true); onMouseEnter?.(e) }}
                onTouchStart={e => { setIntent(true); onTouchStart?.(e) }}
                onFocus={e => { setIntent(true); onFocus?.(e) }}
            />
        )
    }
)

export default IntentLink
