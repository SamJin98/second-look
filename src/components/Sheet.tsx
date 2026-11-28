import { actions } from '@/app/actions'
import { SHELL } from '@/app/store'
import { Button } from '@/components/ui/button'
import { Dialog, DialogBackdrop, DialogClose, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { useT } from './t'

/* For in-app browsers that ignore downloads: the finished picture, to long-press and save. */
export function Sheet() {
  const { app, t } = useT(SHELL)
  return (
    <Dialog open={!!app.sheet} closeOnOutsidePress={false} onOpenChange={(open) => { if (!open) actions.closeSheet() }}>
      <DialogBackdrop />
      <DialogContent initialFocus="#sheet-close">
        {app.sheet && <img src={app.sheet.url} alt={app.sheet.name} className="max-h-[55vh] max-w-full rounded-[4px] bg-stage object-contain" />}
        <DialogTitle className="m-0 text-sm font-normal">{t('sheet.hint')}</DialogTitle>
        <DialogClose id="sheet-close" render={<Button variant="default" />}>{t('close')}</DialogClose>
      </DialogContent>
    </Dialog>
  )
}
