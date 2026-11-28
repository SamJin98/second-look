import * as React from "react"
import { Toggle } from "@ui-sdk/react/toggle"

import { cn } from "@/lib/utils"

/* A picture to tap, with its name underneath: a style or a suggested crop. The pressed one is outlined. */
function Tile({ className, label, star, children, ...props }: Omit<React.ComponentProps<typeof Toggle>, "children"> & { label: string; star?: boolean; children: React.ReactNode }) {
  return (
    <Toggle
      className={cn("group relative flex cursor-pointer flex-col items-stretch gap-[3px] border-0 bg-transparent p-0 text-center outline-none", className as string)}
      {...props}
    >
      <span className="grid aspect-4/3 w-full place-items-center overflow-hidden rounded-[6px] bg-stage outline-2 outline-offset-2 outline-transparent group-focus-visible:outline-foreground group-data-pressed:outline-primary group-data-pressed:group-focus-visible:outline-4 group-data-pressed:group-focus-visible:outline-foreground motion-safe:transition-[outline-color]">
        {children}
      </span>
      <span className="text-xs group-data-pressed:font-bold group-data-pressed:text-primary">{label}</span>
      {star && (
        <span aria-hidden="true" className="absolute top-1 right-1 size-[18px] rounded-full bg-sun text-center text-[11px] leading-[18px] text-ink shadow-[0_0_0_1px_var(--ink)]">
          ★
        </span>
      )}
    </Toggle>
  )
}

export { Tile }
