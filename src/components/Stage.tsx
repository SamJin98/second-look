import * as React from 'react'
import { FileInput, FileInputDropzone, FileInputTrigger } from '@ui-sdk/react/file-input'
import { actions } from '@/app/actions'
import { attachCropDrag } from '@/app/cropdrag'
import { attachView } from '@/app/renderer'
import { SHELL } from '@/app/store'
import { Button } from '@/components/ui/button'
import { Toaster } from '@/components/ui/toaster'
import { cn } from '@/lib/utils'
import { ACCEPT, NO_FILES, filePicker } from './files'
import { useT } from './t'

/* the batch that is being reported: accepted files arrive first, then the ones the type filter turned away */
let accepted = 0

export function Stage() {
  const { app, t } = useT(SHELL)
  const stage = React.useRef<HTMLElement>(null), view = React.useRef<HTMLCanvasElement>(null)
  React.useEffect(() => {
    const c = view.current, s = stage.current
    if (!c || !s) return
    const a = attachView(c, s), b = attachCropDrag(c)
    return () => { a(); b() }
  }, [])
  const crop = app.tab === 'crop'
  const hold = {
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => { try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* pointer already gone */ } actions.setCompare(true) },
    onPointerUp: () => actions.setCompare(false),
    onPointerCancel: () => actions.setCompare(false),
    onLostPointerCapture: () => actions.setCompare(false),
    onBlur: () => actions.setCompare(false),
    onKeyDown: (e: React.KeyboardEvent) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); actions.setCompare(true) } },
    onKeyUp: () => actions.setCompare(false),
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  }
  return (
    <main
      ref={stage}
      className="relative min-h-60 overflow-hidden rounded-lg bg-stage shadow-[0_0_0_1px_var(--rule-strong)] [anchor-name:--stage] [grid-area:stage] max-desk:sticky max-desk:top-[env(safe-area-inset-top,0px)] max-desk:z-5 max-desk:h-[44svh] max-desk:min-h-[230px] max-desk:flex-none max-desk:shadow-[0_0_0_1px_var(--rule-strong),0_0_0_8px_var(--background)]"
    >
      {/* Not the library's Image Cropper: that crops an <img> in whole pixels, and this box lies on a canvas turned
          by any angle and must drag as on the original page. Rings here use the text color: the accent is under 3:1. */}
      <canvas
        ref={view}
        data-testid="view"
        role={crop ? 'application' : 'img'}
        tabIndex={crop ? 0 : undefined}
        aria-label={t(crop ? 'a.crop' : 'a.preview')}
        aria-describedby={crop ? 'crop-keys' : undefined}
        className={cn('absolute inset-0 block size-full outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-foreground focus-visible:outline-solid', crop && 'touch-none')}
      />
      {/* in the Crop tab it would sit on the crop's bottom-left corner */}
      <Button
        variant="bare"
        size="none"
        {...hold}
        className={cn(
          'absolute bottom-2.5 left-2.5 touch-none rounded-full px-3.5 py-1.5 leading-normal [-webkit-touch-callout:none] border border-[#afaba3] font-semibold tracking-[-0.01em] [&:lang(zh)]:tracking-normal focus-visible:ring-foreground focus-visible:ring-offset-stage active:bg-paper active:text-ink',
          app.compare ? 'bg-paper text-ink' : 'bg-ink text-paper',
          crop && 'hidden',
        )}
      >
        {t('compare')}
      </Button>
      {app.empty && !app.photos.length && (
        <FileInputTrigger controller={filePicker} className="absolute inset-0 grid cursor-pointer place-content-center justify-items-center gap-1.5 text-lg font-bold tight outline-none before:mb-1 before:size-32 before:bg-(image:--motif) before:bg-contain before:bg-no-repeat before:content-[''] focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-foreground focus-visible:outline-solid">
          <strong aria-hidden="true" className="text-[34px] leading-none font-normal">＋</strong>
          <span>{t('add')}</span>
        </FileInputTrigger>
      )}
      <FileInput
        controller={filePicker}
        multiple
        accept={ACCEPT}
        value={NO_FILES}
        announcement={() => null}
        onValueChange={(_, details) => {
          accepted = details.added.length
          if (accepted) void actions.addFiles(details.added)
          queueMicrotask(() => { accepted = 0 })
        }}
        onReject={(rejected) => { if (!accepted) void actions.addFiles(rejected.map((r) => r.file)) }}
        className="contents"
      >
        <FileInputDropzone
          target="document"
          pasteTarget="document"
          className={cn('pointer-events-none absolute inset-2 hidden place-items-center rounded-lg border-2 border-dashed border-foreground text-base font-bold data-dragging:grid', app.photos.length ? 'bg-stage/85' : 'bg-stage')}
        >
          {t('drop')}
        </FileInputDropzone>
      </FileInput>
      <Toaster label={t('a.notices')} />
    </main>
  )
}
