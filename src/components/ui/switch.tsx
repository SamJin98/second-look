import * as React from "react"
import { Switch as SwitchPrimitive, SwitchThumb } from "@ui-sdk/react/switch"

import { cn } from "@/lib/utils"

function Switch({ className, ...props }: React.ComponentProps<typeof SwitchPrimitive>) {
  return (
    <SwitchPrimitive
      className={cn(
        "relative inline-flex h-[22px] w-[38px] shrink-0 cursor-pointer items-center rounded-full bg-muted shadow-[inset_0_0_0_1.5px_var(--muted-foreground)] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card data-checked:bg-primary data-checked:shadow-none data-disabled:cursor-default data-disabled:opacity-50",
        className as string
      )}
      {...props}
    >
      <SwitchThumb className="pointer-events-none block size-[18px] translate-x-0.5 rounded-full bg-muted-foreground transition-transform data-checked:translate-x-[18px] data-checked:bg-secondary rtl:-translate-x-0.5 rtl:data-checked:-translate-x-[18px] motion-reduce:transition-none" />
    </SwitchPrimitive>
  )
}

export { Switch }
