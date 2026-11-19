import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const buttonVariants = cva(
  "group/button box-border inline-flex shrink-0 items-center justify-center border border-transparent bg-clip-padding font-bold whitespace-nowrap transition-all outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        // primary — accent bg, white text, blue glow shadow
        primary:
          "bg-accent text-white shadow-[0_8px_24px_-8px_rgba(47,111,219,.5)] hover:bg-accent-hover",
        // dark — ink bg, white text
        dark: "bg-ink text-white hover:bg-ink-soft",
        // outline — 1.5px ink border
        outline:
          "border-[1.5px] border-ink bg-transparent text-ink hover:bg-off aria-expanded:bg-off",
        // outline-light — 1.5px border-strong
        "outline-light":
          "border-[1.5px] border-border-strong bg-transparent text-ink hover:bg-off aria-expanded:bg-off",
        ghost:
          "text-ink hover:bg-off aria-expanded:bg-off",
        destructive:
          "bg-danger-bg text-danger hover:bg-danger-bg/70 focus-visible:border-danger/40 focus-visible:ring-danger/20",
        link: "text-accent underline-offset-4 hover:underline",
        // shadcn default alias, kept for compatibility with existing call sites
        default:
          "bg-accent text-white shadow-[0_8px_24px_-8px_rgba(47,111,219,.5)] hover:bg-accent-hover",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-tint",
      },
      // Height comes from the size and nothing else — never add h-*/py-* to a
      // Button (see the design rules → Control sizes). sm 32 · md 40 (default) · lg 48.
      size: {
        md: "h-10 gap-2 rounded-control px-4 text-sm [&_svg:not([class*='size-'])]:size-4",
        sm: "h-8 gap-1.5 rounded-control-sm px-3 text-[13px] [&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-12 gap-2 rounded-xl px-6 text-base [&_svg:not([class*='size-'])]:size-4",
        // Square icon buttons follow the same three heights.
        icon: "size-10 rounded-control [&_svg:not([class*='size-'])]:size-4",
        "icon-sm": "size-8 rounded-control-sm [&_svg:not([class*='size-'])]:size-3.5",
        "icon-lg": "size-12 rounded-xl [&_svg:not([class*='size-'])]:size-5",
        // Aliases kept so existing call sites compile; they map to the real
        // sizes above (the app-wide sweep replaces them).
        default: "h-10 gap-2 rounded-control px-4 text-sm [&_svg:not([class*='size-'])]:size-4",
        xs: "h-8 gap-1.5 rounded-control-sm px-3 text-[13px] [&_svg:not([class*='size-'])]:size-3.5",
        "icon-xs": "size-8 rounded-control-sm [&_svg:not([class*='size-'])]:size-3.5",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "md",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "md",
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
