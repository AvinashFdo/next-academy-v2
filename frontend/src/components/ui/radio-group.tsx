"use client"

import * as React from "react"
import { Radio as RadioPrimitive } from "@base-ui/react/radio"
import { RadioGroup as RadioGroupPrimitive } from "@base-ui/react/radio-group"

import { cn } from "@/lib/utils"

// A group of radios with arrow-key movement. Put each Radio inside a <label> with its text.
function RadioGroup({ className, ...props }: RadioGroupPrimitive.Props) {
  return (
    <RadioGroupPrimitive
      data-slot="radio-group"
      className={cn("grid gap-2", className)}
      {...props}
    />
  )
}

function Radio({ className, ...props }: RadioPrimitive.Root.Props) {
  return (
    <RadioPrimitive.Root
      data-slot="radio"
      className={cn(
        "peer box-border inline-flex size-[18px] shrink-0 items-center justify-center rounded-full border-[1.5px] border-border-strong bg-white outline-none transition-colors hover:border-accent focus-visible:border-accent focus-visible:ring-3 focus-visible:ring-accent/25 disabled:cursor-not-allowed disabled:opacity-50 data-checked:border-accent",
        className
      )}
      {...props}
    >
      <RadioPrimitive.Indicator
        data-slot="radio-indicator"
        className="size-2.5 rounded-full bg-accent"
      />
    </RadioPrimitive.Root>
  )
}

export { RadioGroup, Radio }
