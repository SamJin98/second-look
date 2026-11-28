import * as React from "react"
import { Button as ButtonPrimitive } from "@ui-sdk/react/button"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const buttonVariants = cva(
  "inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full border leading-[1.3] font-semibold tracking-[-0.01em] whitespace-nowrap [&:lang(zh)]:tracking-normal outline-none select-none touch-manipulation focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background data-disabled:cursor-default data-disabled:opacity-55 motion-safe:transition-colors [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "border-foreground bg-foreground text-background",
        sun: "border-ink bg-sun text-ink paint hover:bg-sun-pale dark:border-sun",
        outline: "border-rule-strong bg-secondary text-secondary-foreground hover:bg-accent",
        ghost: "border-rule-strong bg-transparent hover:bg-accent",
        bare: "border-0 bg-transparent font-normal tracking-normal",
      },
      size: {
        default: "px-4 py-1.5",
        sm: "px-3 py-[3px] text-[13px]",
        icon: "size-[34px] p-0 text-[13px] font-semibold [&_svg]:size-[17px]",
        none: "",
      },
    },
    defaultVariants: { variant: "outline", size: "default" },
  }
)

function Button({
  className,
  variant,
  size,
  ...props
}: React.ComponentProps<typeof ButtonPrimitive> & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-variant={variant ?? "outline"}
      className={cn(buttonVariants({ variant, size }), className as string)}
      {...props}
    />
  )
}

export { Button, buttonVariants }
