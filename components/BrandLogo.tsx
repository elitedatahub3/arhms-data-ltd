import { InstantLogo } from '@/components/InstantLogo'
import { cn } from '@/lib/utils'
import { SantaHat } from '@/components/festive/SantaHat'

interface BrandLogoProps {
    className?: string
    collapsed?: boolean
    hideText?: boolean
    lightText?: boolean
    /** Christmas theme: a Santa hat on the logo. */
    festive?: boolean
}

export function BrandLogo({ className, collapsed = false, hideText = false, lightText = false, festive = false }: BrandLogoProps) {
    const showText = !collapsed && !hideText
    return (
        <div className={cn("flex items-center gap-3 group transition-all duration-300", className)}>
            {/* Logo Icon Container — the outer box lets the hat sit outside the clipped icon */}
            <div className="relative flex-shrink-0">
                <div className="relative w-10 h-10 rounded-2xl overflow-hidden shadow-xl shadow-indigo-500/20 ring-1 ring-white/10 group-hover:scale-110 group-hover:rotate-3 transition-all duration-500">
                    <InstantLogo alt="ARHMS Logo" />
                    {/* Dynamic Shine Effect */}
                    <div className="absolute -inset-full bg-gradient-to-r from-transparent via-white/10 to-transparent skew-x-12 translate-x-[-100%] group-hover:translate-x-[200%] transition-transform duration-1000 ease-in-out" />
                </div>
                {festive && <SantaHat className="absolute -top-3.5 -right-3 w-9 rotate-[22deg]" />}
            </div>

            {/* Logo Text - Hidden when collapsed or explicitly hidden */}
            {showText && (
                <div className="flex flex-col">
                    <span className={cn(
                        "font-heading font-black text-xl tracking-tighter transition-colors duration-300 leading-none",
                        lightText ? "text-white group-hover:text-white/85" : "text-foreground group-hover:text-primary"
                    )}>
                        ARHMS <span className={lightText ? "text-blue-300" : "text-blue-600"}>TECHNOLOGIES</span>
                    </span>
                </div>
            )}
        </div>
    )
}
