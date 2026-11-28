import { FilmStrip } from '@/components/FilmStrip'
import { Header } from '@/components/Header'
import { Sheet } from '@/components/Sheet'
import { Side } from '@/components/Side'
import { Stage } from '@/components/Stage'

/* Photo on a neutral gray mat with the film strip under it; on the right the scope, then three tabs.
   Below 900 px it is one column and the photo stays in view while the panel scrolls. */
export default function App() {
  return (
    <>
      <div className="fixed inset-x-0 top-0 z-10 hidden h-[env(safe-area-inset-top,0px)] bg-background max-desk:block" />
      <div className="grid h-full grid-cols-[minmax(0,1fr)_352px] grid-rows-[auto_minmax(0,1fr)_auto] gap-x-3.5 pr-(--gutter-r) pb-3 pl-(--gutter-l) [--gutter-l:max(16px,env(safe-area-inset-left,0px))] [--gutter-r:max(16px,env(safe-area-inset-right,0px))] [grid-template-areas:'bar_bar'_'stage_side'_'strip_side'] max-desk:flex max-desk:h-auto max-desk:flex-col">
        <Header />
        <Stage />
        <FilmStrip />
        <Side />
      </div>
      <Sheet />
    </>
  )
}
