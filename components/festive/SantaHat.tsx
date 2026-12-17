import hat from './santa-hat.webp'
import { cn } from '@/lib/utils'

/**
 * How the hat is worn on a logo: the brim along the logo's top-right edge, the
 * pompom hanging outside it. In percentages of the logo's box, so the same fit
 * works on the 36px nav logo and the 88px hero logo alike. Use it on a hat
 * placed inside a `relative` box the size of the logo.
 */
export const HAT_ON_LOGO: React.CSSProperties = {
    position: 'absolute',
    width: '98%',
    maxWidth: 'none',
    top: '-25%',
    right: '-37%',
    transform: 'rotate(8deg)',
}

/**
 * A plush Santa hat to perch on a logo or avatar. It never takes clicks.
 *
 * A 13 KB picture of our own drawing, scripts/santa-hat.svg. The drawing's fur
 * and velvet are SVG noise, lighting and blur filters, which phones had to
 * recompute on the page; the picture costs nothing to draw. To change the hat,
 * edit the SVG and export it again as a 280px transparent WebP.
 *
 * A plain <img>, not next/image: the static import is already content-hashed and
 * cached for a year, and next/image would add billed optimisations.
 */
export function SantaHat({ className, style }: { className?: string; style?: React.CSSProperties }) {
    return (
        // eslint-disable-next-line @next/next/no-img-element
        <img
            src={hat.src}
            alt=""
            aria-hidden="true"
            width={280}
            height={280}
            decoding="async"
            draggable={false}
            style={style}
            className={cn('pointer-events-none select-none h-auto', className)}
        />
    )
}
