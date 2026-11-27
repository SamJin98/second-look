import * as React from "react"
import {
  Slider as SliderPrimitive,
  SliderControl,
  SliderThumb,
  SliderTrack,
} from "@ui-sdk/react/slider"

import { cn } from "@/lib/utils"

const TRACKS = {
  temp: "bg-[linear-gradient(to_right,#4f8fe6,#b9bcbc,#e8a53a)]",
  tint: "bg-[linear-gradient(to_right,#46b76a,#b9bcbc,#cf5fc0)]",
  hue: "bg-[linear-gradient(to_right,#e05555,#d8c043,#4fbf6a,#43c4cf,#4f6fe6,#c455d8,#e05555)]",
  aqua: "bg-[linear-gradient(to_right,#5a6fe0,#3f9fe0,#2fc4b8)]",
} as const

type SliderProps = Omit<React.ComponentProps<typeof SliderPrimitive>, "value" | "defaultValue" | "onValueChange" | "onValueCommit"> & {
  value: number
  min?: number
  max?: number
  /** A color scale drawn on the rail instead of the fill. */
  track?: keyof typeof TRACKS
  onValueChange?: (value: number) => void
  onValueCommit?: (value: number) => void
  /** Double click returns the slider to its resting value. */
  onReset?: () => void
  "aria-label"?: string
  "aria-labelledby"?: string
}

/* The fill runs from zero to the value, so a slider that goes both ways fills out from its middle. */
function Slider({ className, value, min = -100, max = 100, track, onValueChange, onValueCommit, onReset, ...props }: SliderProps) {
  const label = props["aria-label"], labelledby = props["aria-labelledby"]
  const pct = (v: number) => ((Math.min(max, Math.max(min, v)) - min) / (max - min)) * 100
  const zero = pct(min < 0 ? 0 : min), at = pct(value)
  return (
    <SliderPrimitive
      value={Math.min(max, Math.max(min, value))}
      min={min}
      max={max}
      onValueChange={(v) => onValueChange?.(v as number)}
      onValueCommit={(v) => onValueCommit?.(v as number)}
      onDoubleClick={onReset}
      className={cn("relative flex w-full touch-none items-center select-none data-disabled:opacity-40", className as string)}
      {...props}
      aria-label={undefined}
      aria-labelledby={undefined}
    >
      <SliderControl className="flex h-6 w-full cursor-pointer items-center max-md:h-8 data-disabled:cursor-default">
        <SliderTrack className={cn("relative h-[3px] w-full rounded-full", track ? TRACKS[track] : "bg-border")}>
          {!track && (
            <span
              aria-hidden="true"
              className="absolute inset-y-0 rounded-full bg-primary"
              style={{ left: `${Math.min(zero, at)}%`, width: `${Math.abs(at - zero)}%` }}
            />
          )}
          <SliderThumb
            aria-label={label}
            aria-labelledby={labelledby}
            className="block size-3.5 rounded-full border-2 border-card bg-foreground has-focus-visible:ring-2 has-focus-visible:ring-ring"
          />
        </SliderTrack>
      </SliderControl>
    </SliderPrimitive>
  )
}

export { Slider }
