import * as React from "react"
import { Input as InputPrimitive } from "@base-ui/react/input"

import { cn } from "@/lib/utils"

const FIELD =
  "box-border h-10 w-full min-w-0 rounded-control border border-border-strong bg-transparent px-3 text-base transition-colors outline-none file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:border-accent focus-visible:ring-3 focus-visible:ring-accent/20 disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm dark:bg-input/30 dark:disabled:bg-input/80 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40"

// Number fields have no browser spinners: they are tiny, unstyled and easy to hit by accident.
const NO_SPINNER =
  "[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"

// An addon is a short unit label ("USD", "%", "min") joined to the field. With one, the
// border and focus ring move to the group so the field and its label read as one control.
type InputProps = React.ComponentProps<"input"> & {
  addonStart?: React.ReactNode
  addonEnd?: React.ReactNode
}

const addonClass =
  "flex shrink-0 items-center bg-header px-3 text-sm text-subtle"

function Input({ className, type, addonStart, addonEnd, ...props }: InputProps) {
  const spinner = type === "number" ? NO_SPINNER : undefined

  if (addonStart == null && addonEnd == null) {
    return (
      <InputPrimitive
        type={type}
        data-slot="input"
        className={cn(FIELD, spinner, className)}
        {...props}
      />
    )
  }

  return (
    <div
      data-slot="input-group"
      className={cn(
        "box-border flex h-10 w-full min-w-0 overflow-hidden rounded-control border border-border-strong bg-white transition-colors focus-within:border-accent focus-within:ring-3 focus-within:ring-accent/20 has-[[aria-invalid=true]]:border-destructive has-[:disabled]:opacity-50",
        className
      )}
    >
      {addonStart != null && <span className={addonClass}>{addonStart}</span>}
      <InputPrimitive
        type={type}
        data-slot="input"
        className={cn(
          "h-full min-w-0 flex-1 bg-transparent px-3 text-sm outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed",
          spinner
        )}
        {...props}
      />
      {addonEnd != null && <span className={addonClass}>{addonEnd}</span>}
    </div>
  )
}

export { Input }
