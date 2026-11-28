import * as React from 'react'
import { FileInputTrigger } from '@ui-sdk/react/file-input'
import { actions } from '@/app/actions'
import { SHELL } from '@/app/store'
import { Button } from '@/components/ui/button'
import { CanvasHost } from './CanvasHost'
import { filePicker } from './files'
import { useT } from './t'

export function FilmStrip() {
  const { app, t } = useT(SHELL)
  const box = React.useRef<HTMLDivElement>(null)
  const curId = app.photos[app.cur]?.id
  /* bring the chosen thumbnail into view, centered, when it is cut off */
  React.useEffect(() => {
    const el = box.current, b = el?.querySelector<HTMLElement>('[aria-current="true"]')
    if (!el || !b) return
    const br = el.getBoundingClientRect(), r = b.getBoundingClientRect()
    if (r.left < br.left || r.right > br.right) el.scrollLeft += r.left - br.left - (br.width - r.width) / 2
  }, [curId])
  return (
    <section className="flex min-w-0 items-center gap-2.5 pt-2.5 [grid-area:strip] max-desk:flex-wrap">
      <FileInputTrigger
        controller={filePicker}
        className="grid h-16 w-[86px] flex-none cursor-pointer place-items-center rounded-[6px] border-[1.5px] border-dashed border-muted-foreground text-center text-xs leading-[1.3] outline-none hover:border-primary hover:text-primary focus-visible:border-primary focus-visible:text-primary focus-visible:ring-2 focus-visible:ring-ring motion-safe:transition-colors"
      >
        <span>
          <strong aria-hidden="true" className="block text-xl leading-none font-normal">＋</strong>
          <span>{t('add')}</span>
        </span>
      </FileInputTrigger>
      <div ref={box} className="flex min-w-0 flex-1 gap-2 overflow-x-auto p-[3px] [scrollbar-width:thin]">
        {app.photos.map((ph, i) => {
          const name = ph.sample ? t('sampleName') : ph.name
          return (
            <Button
              key={ph.id}
              variant="bare"
              size="none"
              title={name}
              aria-label={name}
              aria-current={i === app.cur}
              aria-busy={ph.busy || undefined}
              onClick={() => { void actions.select(i) }}
              className="relative h-16 w-[86px] flex-none overflow-hidden rounded-[5px] bg-stage outline-2 outline-offset-1 outline-solid outline-transparent focus-visible:ring-0 focus-visible:outline-foreground aria-busy:opacity-55 aria-[current=true]:outline-primary aria-[current=true]:focus-visible:outline-foreground motion-safe:transition-[outline-color]"
            >
              <CanvasHost canvas={ph.thumb} className="block size-full [&>canvas]:block [&>canvas]:size-full" />
              {ph.sample && <span className="absolute bottom-[3px] left-[3px] rounded-[3px] bg-scope px-[5px] text-[10px] leading-normal text-scope-foreground">{t('sample')}</span>}
            </Button>
          )
        })}
      </div>
      <p className="m-0 flex-none text-xs text-muted-foreground max-desk:basis-full">{t('privacy')}</p>
    </section>
  )
}
