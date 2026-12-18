import { cn } from '@/lib/utils'
import { HAT_DATA_URI } from './hat-data'

/**
 * How the hat is worn on a logo: the brim along the logo's top-right edge, the
 * pompom hanging outside it. In percentages of the logo's box (logos are square),
 * so the same fit works on the 36px nav logo and the 88px hero logo alike. Use it
 * on a hat placed inside a `relative` box the size of the logo.
 */
export const HAT_ON_LOGO: React.CSSProperties = {
    position: 'absolute',
    width: '98%',
    height: '98%',
    top: '-25%',
    right: '-37%',
    transform: 'rotate(8deg)',
}

/**
 * The hat's picture, once per page: every hat on the page shares it. Rendered by
 * Snowfall, which is on every page that has the Christmas theme.
 */
export const HAT_CSS = `.xmas-hat{display:block;background:url("${HAT_DATA_URI}") center/contain no-repeat}`

/**
 * A plush Santa hat to perch on a logo or avatar. It never takes clicks.
 *
 * The picture is built into the page (HAT_CSS) rather than fetched as a file. As a
 * separate file it did not show on the user's iPhone even though it loaded
 * everywhere we could test, and built in it also appears with the page, like the
 * logo (components/InstantLogo.tsx). Needs HAT_CSS on the page, which Snowfall
 * provides; a page with hats but no snow would have to render it itself.
 *
 * The drawing is scripts/santa-hat.svg; its fur and velvet are SVG filters that
 * phones struggled to draw live, so it ships as a picture of that drawing.
 */
export function SantaHat({ className, style }: { className?: string; style?: React.CSSProperties }) {
    return (
        <span
            aria-hidden="true"
            style={style}
            className={cn('xmas-hat pointer-events-none select-none', className)}
        />
    )
}
