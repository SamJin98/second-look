# Second Look · 第二眼

A second opinion on your photos, for people who do not know how to grade or crop.
给照片一个第二意见：帮新手调色和裁剪的网页。

- **Front end only / 纯前端**: a static site built with Vite, plus one sample photo. No backend, no model.
- **Nothing is uploaded / 不上传**: photos are processed in the browser with Canvas. The page makes no network call of its own.
- **Rule based / 基于规则**: every suggestion comes from a fixed rule and has its own switch.
- 中文 / English, day / night.

## How it works

A histogram sits on top of three tabs.

1. **Diagnose**: what was measured, one line on why, and a switch for each fix. Nothing changes until you ask: press Fix all, or flip the switches one at a time.
2. **Color**: nine looks rendered on your own photo, then the full set of sliders. The sliders show the total of the fixes, the look and your own changes, so picking a look shows what it is made of. Double click a slider to take your own change back.
3. **Crop**: shapes, straighten, six composition guides, suggested crops as pictures, and a live score for the current framing. Tap the photo to mark the subject. With the photo focused, arrow keys move the crop box and Shift with an arrow key resizes it; a screen reader hears the new size and place after each key.

| Fix | Rule |
|---|---|
| Brighten / Darken | median luminance outside the mid-tone range (darkening is always optional: bright scenes are usually meant to be bright) |
| Clear haze | stretch the histogram ends to black and white |
| Recover highlights, Lift shadows | share of pixels near pure white or black |
| Color cast | the brightest, least colorful area should be white; corrected at 70% |
| Richer / Calmer color | mean saturation too low or too high |
| Straighten | Sobel edges and a Hough transform find a near-horizontal line; only one that crosses most of the frame is recommended |
| Crop | the subject is the region that differs most from its surroundings; crops never cut it and keep it where it was framed |

Thresholds and looks are hand-written, not tuned on a photo set. Treat them as a starting point.

## Sample photo

The page opens on Moraine Lake in Banff National Park: [Moraine Lake 17092005.jpg](https://commons.wikimedia.org/wiki/File:Moraine_Lake_17092005.jpg) by Gorgo, from Wikimedia Commons, released into the public domain by its author. The page darkens, flattens and cools it on purpose, so that there is something to fix; the original 2048×1536 file is `public/sample.jpg`, unmodified. If the sample cannot be loaded, the page starts empty and waits for your photos.

## Limits

- HEIC opens only in Safari; convert to JPEG elsewhere.
- On phones, photos above about 16 megapixels are scaled down on save (a browser limit). On a computer they are saved at full size.
- Rules cannot tell which way a person is facing, so crops never push the subject to one side.

## Stack

Vite, React 19, TypeScript and Tailwind CSS v4, laid out the shadcn/ui way: theme tokens in `src/index.css`, small styled wrappers in `src/components/ui`. Interactive behaviour (tabs, switches, sliders, segmented controls, toggles, tooltips, toasts, the collapsible, the dialog, the file input, meters) comes from [UI SDK](https://ui-sdk.dev) (`@ui-sdk/react`), which ships unstyled, accessible components. Fonts are self-hosted through Fontsource. Tests run on Vitest; the end-to-end test drives headless Chromium with Playwright.

Where the original page and the library's defaults disagree, the wrappers keep the original: Enter presses a switch or a chip as Space does, Page Up and Page Down move a slider a tenth of its range and Shift does not change an arrow key, a vertical swipe that starts on a slider scrolls the page, and a status message keeps its time while the window is inactive and is not a tab stop. Two things follow the library instead: the tab list and the chip rows are one tab stop each and move with the arrow keys. The crop box is drawn and dragged on the canvas by the app, not by UI SDK's Image Cropper: that component crops an `<img>` in whole pixels with quarter turns, and this box sits on a photo straightened by any angle, with guides, a marked subject and the original page's drag rules.

## Project structure

```
index.html            the page shell
public/sample.jpg     the sample photo, unmodified
src/
  main.tsx            starts the app layer, then React
  App.tsx             the layout: photo and film strip on the left, a 352 px panel on the right;
                      one column with a sticky photo under 900 px
  index.css           Tailwind theme: the palette as shadcn tokens, light and dark
  engine/             the rules, with no DOM: color pipeline, geometry, crop rules, pixel analysis,
                      fix rules, zip. Proven against the original page by parity tests
  i18n/               the Chinese and English tables and tr()
  app/                the app layer, outside React's render path
    store.ts          session state, subscribe / snapshot and the useApp() hook
    photos.ts         decoding, the 2048 px working copy (four are kept), thumbnails, the add queue
    renderer.ts       the stage canvas: geometry, color, crop overlay, histogram, idle work
    cropdrag.ts       pointer and keyboard handling for the crop box
    save.ts           full-size rendering in strips, JPEG and zip saving
    findings.ts       the rows of the Diagnose tab, as a pure function
    actions.ts        every user action
    boot.ts           start-up: language, theme, the sample, window.__secondLook
  components/         Header, Stage, FilmStrip, Scope, the three tab panels, the save sheet
    ui/               shadcn-style wrappers around UI SDK parts
e2e/smoke.mjs         end-to-end smoke test
legacy/               the original single-file page and the reference engine cut from it,
                      kept as the specification for the parity tests
tools/make-oracle.py  regenerates legacy/oracle.cjs from legacy/index.html
```

Photos are plain objects that own their canvases and are changed in place; components re-render when the store's version is bumped. A drag bumps with a topic (`crop`, `adjust`, `clip`), and only the components that show it render: the size in the header and the score while the crop box moves, the open panel while a slider moves. Canvases are drawn by the app layer and only placed by React. `window.__secondLook = { state, actions }` gives tests read access to the session and the action functions.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | development server |
| `npm run build` | type-check, then build the static site into `dist/` |
| `npm run preview` | serve `dist/` locally |
| `npm test` | unit and component tests (Vitest) |
| `npm run typecheck` | `tsc -b` |
| `npm run lint` | oxlint |
| `npm run e2e` | build, serve with `vite preview` and run `e2e/smoke.mjs` in headless Chromium (needs Playwright; `node e2e/smoke.mjs --no-build` reuses `dist/`) |

The sample is fetched as `/sample.jpg`, so open the site over http (`npm run dev` or `npm run preview`), not from disk.

## Deploy

`dist/` is a static site and can be hosted anywhere. This repository deploys to Vercel on every push to `main` (`vercel.json`: `npm run build`, output `dist`).
