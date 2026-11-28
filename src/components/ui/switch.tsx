import * as React from "react"
import { Switch as SwitchPrimitive, SwitchThumb, createSwitchController } from "@ui-sdk/react/switch"

import { cn } from "@/lib/utils"

function Switch({ className, controller, onKeyDown, ...props }: React.ComponentProps<typeof SwitchPrimitive>) {
  const [own] = React.useState(createSwitchController)
  const ctl = controller ?? own
  return (
    /* The library puts a hidden, absolutely placed checkbox beside the button. Without a positioned parent it
       escapes a scrolling panel and stretches the page. */
    <span className="relative inline-flex shrink-0">
      <SwitchPrimitive
        controller={ctl}
        /* Enter presses a plain button, which the switch was on the original page; the library leaves Enter to forms */
        onKeyDown={(e) => {
          onKeyDown?.(e)
          if (e.key === "Enter" && !props.readOnly) ctl.toggle({ reason: "press", event: e.nativeEvent })
        }}
        className={cn(
          "relative inline-flex h-[22px] w-[38px] shrink-0 cursor-pointer items-center rounded-full bg-transparent shadow-[inset_0_0_0_1.5px_var(--rule-strong)] outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card data-checked:bg-primary data-disabled:cursor-default data-disabled:opacity-50 motion-safe:transition-colors",
          /* the edge is a shadow and the states are fills: forced colors drop both */
          "forced-color-adjust-none forced-colors:bg-[ButtonFace] forced-colors:outline-[1.5px] forced-colors:-outline-offset-[1.5px] forced-colors:outline-[ButtonText] forced-colors:outline-solid forced-colors:data-checked:bg-[Highlight]",
          className as string
        )}
        {...props}
      >
        <SwitchThumb className="pointer-events-none block size-[18px] translate-x-0.5 rounded-full bg-foreground scale-[0.78] transition-transform data-checked:translate-x-[18px] data-checked:bg-card forced-colors:bg-[ButtonText] forced-colors:data-checked:bg-[HighlightText] rtl:-translate-x-0.5 rtl:data-checked:-translate-x-[18px] motion-reduce:transition-none" />
      </SwitchPrimitive>
    </span>
  )
}

export { Switch }
