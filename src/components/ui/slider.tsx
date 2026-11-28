import * as React from "react"
import {
  Slider as SliderPrimitive,
  SliderControl,
  SliderThumb,
  SliderTrack,
} from "@ui-sdk/react/slider"

import { cn } from "@/lib/utils"

const TRACKS = {
  "t-temp": "bg-[linear-gradient(to_right,#4f8fe6,#b9bcbc,#e8a53a)]",
  "t-tint": "bg-[linear-gradient(to_right,#46b76a,#b9bcbc,#cf5fc0)]",
  "t-hue": "bg-[linear-gradient(to_right,#e05555,#d8c043,#4fbf6a,#43c4cf,#4f6fe6,#c455d8,#e05555)]",
  "t-aqua": "bg-[linear-gradient(to_right,#5a6fe0,#3f9fe0,#2fc4b8)]",
} as const

type SliderProps = Omit<React.ComponentProps<typeof SliderPrimitive>, "value" | "defaultValue" | "onValueChange" | "onValueCommit" | "largeStep"> & {
  value: number
  min?: number
  max?: number
  step?: number
  /** A color scale drawn on the rail instead of the fill. */
  track?: keyof typeof TRACKS
  onValueChange?: (value: number) => void
  onValueCommit?: (value: number) => void
  /** Double click returns the slider to its resting value. */
  onReset?: () => void
  "aria-label"?: string
  "aria-labelledby"?: string
}

/* The fill runs from zero to the value, so a slider that goes both ways fills out from its middle. Keys and touch
   follow the range input of the original page: see largeStep, the Shift key and touch-pan-y below. */
function Slider({ className, value, min = -100, max = 100, step = 1, track, onValueChange, onValueCommit, onReset, ...props }: SliderProps) {
  const label = props["aria-label"], labelledby = props["aria-labelledby"]
  const shown = Math.min(max, Math.max(min, value))
  const pct = (v: number) => ((Math.min(max, Math.max(min, v)) - min) / (max - min)) * 100
  const zero = pct(min < 0 ? 0 : min), at = pct(value)
  return (
    <SliderPrimitive
      value={shown}
      min={min}
      max={max}
      step={step}
      largeStep={Math.max(step, (max - min) / 10)}
      onValueChange={(v, details) => {
        /* a range input moves one step for an arrow key, with or without Shift; the library would move a large step */
        let next = v as number
        const e = details.reason === "step-key" ? details.event : undefined
        if (e?.shiftKey && e.key.startsWith("Arrow")) next = Math.min(max, Math.max(min, +(shown + Math.sign(next - shown) * step).toFixed(6)))
        onValueChange?.(next)
      }}
      onValueCommit={(v) => onValueCommit?.(v as number)}
      onDoubleClick={onReset}
      className={cn("relative flex w-full touch-pan-y items-center select-none data-disabled:opacity-40", className as string)}
      {...props}
      aria-label={undefined}
      aria-labelledby={undefined}
    >
      {/* A vertical swipe that starts here scrolls the page. The library sets touch-action: none inline, hence the ! */}
      <SliderControl className="relative flex h-6 w-full cursor-pointer touch-pan-y! items-center px-2 max-desk:h-8 data-disabled:cursor-default">
        <span aria-hidden="true" className={cn("absolute inset-x-0 top-1/2 -translate-y-1/2 rounded-full", track ? cn("h-[7px] border border-rule-strong", TRACKS[track]) : "h-0.5 bg-rule-strong forced-color-adjust-none forced-colors:bg-[CanvasText]")}>
          {!track && (
            <span className="absolute -inset-y-[1.5px] rounded-full bg-primary forced-colors:bg-[Highlight]" style={{ left: `${Math.min(zero, at)}%`, width: `${Math.abs(at - zero)}%` }} />
          )}
        </span>
        {/* the thumb travels between the rail's ends without overhanging them, like a native range input */}
        <SliderTrack className="relative h-[3px] flex-1">
          <SliderThumb
            aria-label={label}
            aria-labelledby={labelledby}
            className="block size-4 rounded-full border-2 border-foreground bg-card has-focus-visible:ring-2 has-focus-visible:ring-ring has-focus-visible:ring-offset-2 has-focus-visible:ring-offset-card"
          />
        </SliderTrack>
      </SliderControl>
    </SliderPrimitive>
  )
}

export { Slider }
