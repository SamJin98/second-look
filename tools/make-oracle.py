"""Regenerate legacy/oracle.cjs: the pure functions of the original single-file page (legacy/index.html),
wrapped so Node can load them. Parity tests compare the TypeScript engine against it."""
import re

s = open('legacy/index.html', encoding='utf8').read()
js = re.search(r"<script>\n(.*)</script>", s, re.S).group(1)

def between(a, b):
    i = js.index(a); j = js.index(b, i); return js[i:j]

core = between("/* ================= parameters ================= */", "/* ================= sample ================= */")
zipc = between("const CRC = (() =>", "$('#btnExportAll').addEventListener")

a = re.search(r"function analyze\(ph\) \{\n.*?const d = cx\.getImageData\(0, 0, W, H\)\.data, n = W \* H;\n", core, re.S)
core = core[:a.start()] + "function analyzePixels(d, W, H, ph) {\n  const n = W * H;\n" + core[a.end():]
b = re.search(r"function makeBlur\(canvas\) \{.*?\n\}\n", core, re.S)
core = core[:b.start()] + "function blurLuma(l, w, h) { return { w, h, d: boxBlur(boxBlur(l, w, h, 6), w, h, 6) }; }\n" + core[b.end():]
c = re.search(r"function drawGeom\(ctx, img, iw, ih, angle, rect, outW, outH\) \{.*?\n\}\n", core, re.S)
core = core[:c.start()] + core[c.end():]
core = core.replace("function initPhoto(ph) {\n  ph.angle = 0; ph.subj = null;\n  const an = analyze(ph);", "function initPhotoFrom(ph, an) {\n  ph.angle = 0; ph.subj = null;")

head = """/* GENERATED from legacy/index.html by tools/make-oracle.py. Do not edit.
   The pure functions of the original single-file page, used as the reference in parity tests. */
'use strict';
const window = { matchMedia: null };
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const signed = (v, d = 0) => (v > 0 ? '+' : v < 0 ? '\\u2212' : '') + Math.abs(v).toFixed(d);
"""
names = sorted(set(re.findall(r"^(?:async )?function (\w+)\(", core + zipc, re.M)) | set(re.findall(r"^const (\w+) = ", core + zipc, re.M)))
names = [n for n in names if n not in ('state', 'cur')]
tail = "\nfunction setMaxPx(v) { maxPx = v; }\nmodule.exports = { clamp, signed, setMaxPx, " + ", ".join(names) + " };\n"
open('legacy/oracle.cjs', 'w', encoding='utf8').write(head + core + zipc + tail)
print('wrote legacy/oracle.cjs with', len(names) + 3, 'exports')
