import * as React from 'react'
import { DEF, GROUPS, LOOKS, LOOK_AMT, fmtParam } from '@/engine'
import type { SliderItem } from '@/engine'
import type { Key } from '@/i18n'
import { actions, sliderValue } from '@/app/actions'
import { lookCanvas } from '@/app/renderer'
import type { Photo, Topic } from '@/app/store'
import { Button } from '@/components/ui/button'
import { Fold } from '@/components/ui/collapsible'
import { Tile } from '@/components/ui/toggle'
import { CanvasHost } from './CanvasHost'
import { DABS, Foot, Group, Heading, Tiles } from './parts'
import { SliderRow } from './SliderRow'
import { useT } from './t'

/* the panel follows its own sliders while they are dragged, not the crop box or the histogram */
const ADJUST: readonly Topic[] = ['adjust']

function Param({ ph, item, label, scope }: { ph: Photo | undefined; item: SliderItem; label: string; scope?: string }) {
  const k = item.key, v = ph ? sliderValue(ph, k) : DEF[k]
  const change = React.useCallback((x: number) => actions.setParam(k, x), [k]), reset = React.useCallback(() => actions.resetParam(k), [k])
  return (
    <SliderRow
      label={label}
      scope={scope}
      text={ph ? fmtParam(k, v) : ''}
      value={v}
      min={item.min ?? -100}
      max={item.max ?? 100}
      step={1}
      track={item.track}
      data-param={k}
      onValueChange={change}
      onReset={reset}
    />
  )
}

/* Nine styles shown on this photo, then every slider. A slider shows fixes + style + your own change. */
export function ColorPanel() {
  const { app, t, ph } = useT(ADJUST)
  const ids = React.useId()
  const rec = ph?.base ? ph.base.look : null, amt = ph ? ph.lookAmt : LOOK_AMT
  const rank = (id: string): number => (id === 'none' ? 0 : id === rec ? 1 : 2)
  const looks = LOOKS.slice().sort((a, b) => rank(a.id) - rank(b.id))
  const many = app.photos.filter((p) => !p.sample).length > 1
  return (
    <>
      <Group>
        <Heading>{t('h.style')}</Heading>
        <Tiles>
          {ph && looks.map((L) => (
            <Tile key={L.id} data-k={L.id} label={t(('lk.' + L.id) as Key)} star={L.id === rec} pressed={ph.look === L.id} onPressedChange={() => actions.setLook(L.id)}>
              <CanvasHost canvas={lookCanvas(L.id)} className="block size-full [&>canvas]:block [&>canvas]:size-full" />
            </Tile>
          ))}
        </Tiles>
        <SliderRow
          label={t('strength')}
          text={String(amt)}
          value={amt}
          min={0}
          max={100}
          step={1}
          disabled={ph?.look === 'none'}
          data-param="lookAmt"
          onValueChange={actions.setLookAmt}
        />
      </Group>
      <div className="flex flex-col gap-4">
        {GROUPS.map((g, i) => {
          /* Saturation, Hue and Brightness under Sky and water are named with their heading */
          const head = ids + g.title, scope = g.title === 'g.blues' ? head : undefined
          const rows = g.items.map((it) => <Param key={it.key} ph={ph} item={it} label={t(('s.' + it.key) as Key)} scope={scope} />)
          return g.fold
            ? <Fold key={g.title} title={t(g.title as Key)} open={app.splitOpen} onOpenChange={actions.setSplitOpen}>{rows}</Fold>
            : <Group key={g.title}><Heading id={head} className={DABS[(i + 1) % DABS.length]}>{t(g.title as Key)}</Heading>{rows}</Group>
        })}
      </div>
      <Foot>
        <Button size="sm" onClick={actions.resetColor}>{t('resetColor')}</Button>
        {many && <Button size="sm" onClick={actions.applyColorToAll}>{t('applyAll')}</Button>}
      </Foot>
    </>
  )
}

