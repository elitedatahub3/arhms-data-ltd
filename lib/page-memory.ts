import { useCallback, useState, type SetStateAction } from 'react'

/**
 * Remembers what a page last showed, so coming back to it shows that at once
 * instead of grey boxes. The page must still fetch on every visit: this is only
 * what is on screen until the fresh figures land, never a reason to skip them.
 *
 * In memory only (gone on reload, never saved on the device) and keyed by user id,
 * so one account can never see another's figures. Cleared on sign-out.
 */
const memory = new Map<string, unknown>()

const keyFor = (userId: string | undefined, name: string) => (userId ? `${userId}:${name}` : null)

export function hasPageMemory(userId: string | undefined, name: string) {
    const key = keyFor(userId, name)
    return key !== null && memory.has(key)
}

export function clearPageMemory() {
    memory.clear()
}

/** useState that starts from the last value this user saw under `name`. */
export function useRemembered<T>(userId: string | undefined, name: string, initial: T) {
    const key = keyFor(userId, name)
    const [value, setValue] = useState<T>(() =>
        key !== null && memory.has(key) ? (memory.get(key) as T) : initial
    )
    const remember = useCallback((action: SetStateAction<T>) => {
        setValue(prev => {
            const next = typeof action === 'function' ? (action as (p: T) => T)(prev) : action
            if (key !== null) memory.set(key, next)
            return next
        })
    }, [key])
    return [value, remember] as const
}
