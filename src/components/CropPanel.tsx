import * as React from 'react'
import { OVERLAYS, RATIOS } from '@/engine'
import type { AspectKey, OverlayKey } from '@/engine'
import type { Key } from '@/i18n'
import { actions } from '@/app/actions'
import type { Topic } from '@/app/store'
import { Button } from '@/components/ui/button'
import { ScoreMeter } from '@/components/ui/meter'
import { Segmented, SegmentedItem } from '@/components/ui/segmented'
import { Tile } from '@/components/ui/toggle'
import { CanvasHost } from './CanvasHost'
import { DABS, Foot, Group, Heading, Hint, Tiles } from './parts'
import { SliderRow } from './SliderRow'
import { useT } from './t'

const SHAPES = Object.keys(RATIOS) as AspectKey[]
const ADJUST: readonly Topic[] = ['adjust'], CROP: readonly Topic[] = ['crop']

/* its own component: the score follows the crop box while it is dragged, and nothing else in the panel does */
function Meters() {
  const { app, t } = useT(CROP)
  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)_3ch] items-center gap-x-2.5 gap-y-1.5 text-[13px]">
      {app.meters.map((m) => <ScoreMeter key={m.key} label={t(m.key)} value={m.value} />)}
    </div>
  )
}

/* Shape, straighten, guides, suggested crops as pictures, and a score for the framing as it is. */
export function CropPanel() {
  const { app, t, ph } = useT(ADJUST)
  const ids = React.useId()
  const angle = ph ? ph.angle : 0
  return (
    <>
      <Group>
        <Heading id={ids + 'r'}>{t('h.ratio')}</Heading>
        <Segmented aria-labelledby={ids + 'r'} data-testid="aspects" value={ph ? ph.aspect : ''} onValueChange={(k) => actions.setAspect(k as AspectKey)} onReselect={(k) => actions.setAspect(k as AspectKey)}>
          {SHAPES.map((k) => <SegmentedItem key={k} value={k}>{k === 'free' || k === 'orig' ? t(('r.' + k) as Key) : k}</SegmentedItem>)}
        </Segmented>
      </Group>
      <Group>
        <SliderRow
          label={t('s.rotate')}
          text={angle.toFixed(1) + '°'}
          value={angle}
          min={-15}
          max={15}
          step={0.1}
          data-param="angle"
          onValueChange={actions.setAngle}
          onReset={actions.resetAngle}
        />
        <Foot>
          <Button size="sm" onClick={actions.levelHorizon}>{t('autoLevel')}</Button>
          <Button size="sm" onClick={actions.resetCrop}>{t('resetCrop')}</Button>
        </Foot>
      </Group>
      <Group>
        <Heading id={ids + 'g'} className={DABS[1]}>{t('h.guides')}</Heading>
        <Segmented aria-labelledby={ids + 'g'} data-testid="overlays" value={app.overlay} onValueChange={(k) => actions.setOverlay(k as OverlayKey)} onReselect={(k) => actions.setOverlay(k as OverlayKey)}>
          {OVERLAYS.map((k) => <SegmentedItem key={k} value={k}>{t(('ov.' + k) as Key)}</SegmentedItem>)}
        </Segmented>
      </Group>
      <Group>
        <Heading className={DABS[2]}>{t('h.crops')}</Heading>
        <Tiles data-testid="crops">
          {app.crops.map((s) => (
            <Tile key={s.key} data-k={s.key} label={s.key === 'full' || s.key === 'tight' ? t(('cr.' + s.key) as Key) : s.key} pressed={s.selected} onPressedChange={() => actions.pickCrop(s)}>
              <CanvasHost canvas={s.canvas} className="contents [&>canvas]:block [&>canvas]:max-w-full" />
            </Tile>
          ))}
        </Tiles>
        <Hint>{t('hint.subject')}</Hint>
        {/* no keyboard on a phone; hidden text still describes the canvas */}
        <Hint id="crop-keys" className="pointer-coarse:hidden">{t('hint.cropKeys')}</Hint>
      </Group>
      <Group>
        <Heading>{t('h.now')}</Heading>
        <Meters />
      </Group>
    </>
  )
}
