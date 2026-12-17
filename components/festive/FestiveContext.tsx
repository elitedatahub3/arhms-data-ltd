'use client'

import { createContext, useContext } from 'react'

/**
 * Whether the Christmas theme is on for this dashboard. The dashboard layout
 * reads the admin switch once and provides it here, so the header and pages
 * do not each fetch it again.
 */
export const FestiveContext = createContext(false)

export function useFestive() {
    return useContext(FestiveContext)
}
