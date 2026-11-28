import * as React from "react"
import { Meter as Root, MeterIndicator, MeterLabel, MeterTrack } from "@ui-sdk/react/meter"

type Props = { label: string; value: number | null }
const shown = (value: number | null): number | null => (value === null ? null : Math.round(value * 100))

/* One line of the framing score: name, bar, number. A null value means the rule does not apply.
   It renders again only when the whole number it shows changes: the score moves with every step of a drag. */
const ScoreMeter = React.memo(function ScoreMeter({ label, value }: Props) {
  const pct = shown(value) ?? 0
  return (
    <Root value={pct} min={0} max={100} getValueLabel={() => (value === null ? "—" : String(pct))} className="contents">
      <MeterLabel>{label}</MeterLabel>
      <MeterTrack className="h-2 overflow-hidden rounded-full border border-rule-strong">
        <MeterIndicator className="block h-full bg-primary" />
      </MeterTrack>
      <span aria-hidden="true" className="text-right font-mono text-[11px] text-muted-foreground tabular-nums">
        {value === null ? "—" : pct}
      </span>
    </Root>
  )
}, (a, b) => a.label === b.label && shown(a.value) === shown(b.value))

export { ScoreMeter }
