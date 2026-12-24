/**
 * Writes top/right/bottom/left before every `inset` declaration.
 *
 * Tailwind 3 compiles `inset-0` to the shorthand `inset: 0px` only. Browsers older
 * than Chrome 87 / Safari 14.1 (old Android WebViews and Samsung Internet, still
 * common on budget phones) drop it, so every `fixed inset-0` overlay lost its
 * position: the data page's checkout sheet rendered off-screen at the bottom of the
 * page, and tapping a bundle card looked like it did nothing.
 *
 * The longhands come first so a browser that knows `inset` still uses it.
 */
const EDGES = ['top', 'right', 'bottom', 'left']

/** Splits a value on top-level spaces, so `calc(1px + 2px) 0` stays two parts. */
function splitValue(value) {
    const parts = []
    let depth = 0
    let current = ''
    for (const ch of value.trim()) {
        if (ch === '(') depth++
        if (ch === ')') depth--
        if (/\s/.test(ch) && depth === 0) {
            if (current) parts.push(current)
            current = ''
        } else {
            current += ch
        }
    }
    if (current) parts.push(current)
    return parts
}

/** CSS shorthand expansion: 1 → all, 2 → v h, 3 → t h b, 4 → t r b l. */
function expand(parts) {
    const [t, r = t, b = t, l = r] = parts
    return [t, r, b, l]
}

module.exports = () => ({
    postcssPlugin: 'inset-fallback',
    Declaration: {
        inset(decl) {
            const parts = splitValue(decl.value)
            if (parts.length < 1 || parts.length > 4) return
            // Already expanded (the plugin runs once per declaration, but be safe).
            const prev = decl.prev()
            if (prev && prev.type === 'decl' && prev.prop === 'left' && prev.raws.insetFallback) return
            expand(parts).forEach((value, i) => {
                const longhand = decl.cloneBefore({ prop: EDGES[i], value })
                longhand.raws.insetFallback = true
            })
        },
    },
})
module.exports.postcss = true
