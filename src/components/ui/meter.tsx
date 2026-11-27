import { Meter as Root, MeterIndicator, MeterLabel, MeterTrack } from "@ui-sdk/react/meter"

/* One line of the framing score: name, bar, number. A null value means the rule does not apply. */
function ScoreMeter({ label, value }: { label: string; value: number | null }) {
  const pct = value === null ? 0 : Math.round(value * 100)
  return (
    <Root value={pct} min={0} max={100} className="contents">
      <MeterLabel className="text-[0.8125rem]">{label}</MeterLabel>
      <MeterTrack className="h-[5px] overflow-hidden rounded-full bg-border">
        <MeterIndicator className="block h-full rounded-full bg-primary" />
      </MeterTrack>
      <span aria-hidden="true" className="text-right font-mono text-xs text-muted-foreground tabular-nums">
        {value === null ? "—" : pct}
      </span>
    </Root>
  )
}

export { ScoreMeter }
