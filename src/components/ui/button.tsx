import * as React from "react"
import { Button as ButtonPrimitive } from "@ui-sdk/react/button"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const buttonVariants = cva(
  "inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-md border text-sm font-medium whitespace-nowrap transition-colors outline-none select-none touch-manipulation focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background data-disabled:pointer-events-none data-disabled:opacity-55 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "border-primary bg-primary font-semibold text-primary-foreground hover:bg-primary/90",
        outline: "border-border bg-secondary text-secondary-foreground hover:border-muted-foreground",
        ghost: "border-transparent hover:bg-accent hover:text-accent-foreground",
        chip: "rounded-full border-border bg-transparent font-normal hover:border-muted-foreground",
      },
      size: {
        default: "h-8.5 px-3.5",
        sm: "h-7 px-2.5 text-[0.8125rem]",
        icon: "size-8.5 border-border",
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
