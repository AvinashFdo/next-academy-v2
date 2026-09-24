import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-xl border border-transparent bg-clip-padding text-sm font-semibold whitespace-nowrap transition-all outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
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
      size: {
        default: "h-10 gap-1.5 px-4 has-data-[icon=inline-end]:pr-3 has-data-[icon=inline-start]:pl-3",
        xs: "h-6 gap-1 rounded-lg px-2 text-xs in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-7 gap-1 rounded-lg px-2.5 text-[0.8rem] in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-12 gap-2 px-6 text-base has-data-[icon=inline-end]:pr-4 has-data-[icon=inline-start]:pl-4",
        icon: "size-10",
        "icon-xs":
          "size-6 rounded-lg in-data-[slot=button-group]:rounded-lg [&_svg:not([class*='size-'])]:size-3",
        "icon-sm":
          "size-7 rounded-lg in-data-[slot=button-group]:rounded-lg",
        "icon-lg": "size-12",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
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
