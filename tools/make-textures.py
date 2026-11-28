#!/usr/bin/env python3
"""Paints the textures of the interface into src/assets/paint/.

  ground.webp        640 px tile of brush-stroke relief, already in the colour of the day ground
  ground-night.webp  the same relief in the navy of the night ground, quieter and with the lights held back
  paper.webp         256 px tile of paper grain in the colour of the header band
  paper-night.webp   the grain on the night band
  daub.webp          160 px tile of small relief, mid gray where the paint is flat; laid over the colour of a
                     small thing (a sun button, a label's dab) with background-blend-mode: soft-light
  edge.svg           1200 px wide mask with a brushed lower edge, for the header
  stroke.svg         one short brush mark, the mask of the selected tab's underline
  motif.webp         three dabs of paint for the empty stage

The large tiles carry their colour, so the page lays them down as plain images and blends nothing. The colours
here are the ones in src/index.css (--background and --band, day and night); change them together.

Everything is drawn from a fixed seed, so a run gives the same files. Needs numpy and Pillow.

  python3 tools/make-textures.py
"""
from pathlib import Path

import numpy as np
from PIL import Image

OUT = Path(__file__).resolve().parent.parent / "src" / "assets" / "paint"
SEED = 20261128

GROUND, GROUND_NIGHT = "#e2d9c8", "#121a2e"
BAND, BAND_NIGHT = "#f1ece2", "#1b2a50"


def smooth1d(a, n):
    """Box-blur a periodic 1-D array n times."""
    for _ in range(n):
        a = (np.roll(a, 1) + a + np.roll(a, -1)) / 3
    return a


def blur(a, n=1):
    """Small periodic blur of a 2-D array."""
    for _ in range(n):
        a = (np.roll(a, 1, 0) + 2 * a + np.roll(a, -1, 0)) / 4
        a = (np.roll(a, 1, 1) + 2 * a + np.roll(a, -1, 1)) / 4
    return a


def smoothstep(x):
    x = np.clip(x, 0, 1)
    return x * x * (3 - 2 * x)


def stroke(rng, cx, cy, ang, length, width, curve):
    """One brush stroke in its own window: returns (ys, xs, height, cover).

    The paint is thick where the brush lands, runs thin and streaky toward the far end, and is pushed up into
    a ridge along both sides. Bristles leave furrows that run the length of the stroke."""
    r = int(length / 2 + width)
    ys = np.arange(-r, r + 1) + int(round(cy))
    xs = np.arange(-r, r + 1) + int(round(cx))
    dy, dx = np.meshgrid(ys - cy, xs - cx, indexing="ij")
    ca, sa = np.cos(ang), np.sin(ang)
    u = dx * ca + dy * sa
    v = -dx * sa + dy * ca - curve * u * u
    s = u / (length / 2)
    t = v / (width / 2)
    nb = max(8, int(width / 2.2))
    bristle = smooth1d(rng.normal(0, 1, nb), 1)
    bristle /= np.abs(bristle).max() + 1e-6
    ends = smooth1d(rng.uniform(0, 1, nb), 1)
    bi = np.clip(((t + 1) / 2 * (nb - 1)), 0, nb - 1)
    b0 = np.floor(bi).astype(int)
    b1 = np.minimum(b0 + 1, nb - 1)
    f = bi - b0
    br = bristle[b0] * (1 - f) + bristle[b1] * f
    en = ends[b0] * (1 - f) + ends[b1] * f
    run = (s + 1) / 2
    across = smoothstep((1 - np.abs(t)) / 0.16)
    start = smoothstep((s + 1 - 0.18 * t * t) / 0.10)
    end = smoothstep((1 - 0.42 * en - s) / 0.12)
    cover = across * start * end
    ridge = np.exp(-(((1 - np.abs(t)) / 0.2) ** 2))
    load = np.exp(-((run / 0.3) ** 2))
    height = 0.42 * br * (0.45 + 0.55 * run) + 0.55 * ridge + 0.5 * load
    return ys, xs, height, cover


def relief(height, light=(-0.62, -0.78), gain=1.0):
    """Shade a periodic height field from the upper left. 0 is flat."""
    h = blur(height, 1)
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / 2
    gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / 2
    return -(gx * light[0] + gy * light[1]) * gain


def impasto_height(rng, n=640, count=340, scale=1.0):
    """A field of overlapping strokes that follow a slowly turning direction, drawn on a torus so it tiles."""
    h = np.zeros((n, n))
    k = 2 * np.pi / n
    ph = rng.uniform(0, 2 * np.pi, 6)
    for _ in range(count):
        cx, cy = rng.uniform(0, n, 2)
        flow = (
            0.9 * np.sin(k * cx + ph[0]) * np.cos(k * cy + ph[1])
            + 0.7 * np.sin(2 * k * cy + ph[2])
            + 0.5 * np.cos(k * (cx + cy) + ph[3])
        )
        ang = -0.45 + 1.1 * flow + rng.normal(0, 0.45)
        length = rng.uniform(90, 230) * scale
        width = rng.uniform(26, 58) * scale
        curve = rng.normal(0, 0.0016) / scale
        ys, xs, sh, cover = stroke(rng, cx, cy, ang, length, width, curve)
        win = np.ix_(ys % n, xs % n)
        h[win] = h[win] * (1 - cover) + (sh + rng.uniform(-0.1, 0.1)) * cover
    return h


def rolled(a, amp):
    """Signed relief around zero, within -amp..amp, with the extremes rolled off."""
    a = a - a.mean()
    a = np.tanh(a / (2.2 * a.std())) * amp
    return a - a.mean()


def to_gray(a, amp):
    """Signed relief to an 8-bit tile whose mean is mid gray."""
    return np.clip(np.round(127.5 + 127.5 * rolled(a, amp)), 0, 255).astype(np.uint8)


def rgb(colour):
    return np.array([int(colour[i : i + 2], 16) for i in (1, 3, 5)]) / 255


def baked(a, amp, colour):
    """The relief laid over a flat colour the way soft-light would blend it, as an RGB tile whose mean is that colour."""
    cb = rgb(colour)[None, None, :]
    cs = (0.5 + 0.5 * rolled(a, amp))[..., None]
    d = np.where(cb <= 0.25, ((16 * cb - 12) * cb + 4) * cb, np.sqrt(cb))
    out = np.where(cs <= 0.5, cb - (1 - 2 * cs) * cb * (1 - cb), cb + (2 * cs - 1) * (d - cb))
    out += cb - out.mean(axis=(0, 1), keepdims=True)
    return Image.fromarray(np.clip(np.round(out * 255), 0, 255).astype(np.uint8), "RGB")


def grain(rng, n=256):
    """Paper grain: noise kept to a band of fine wavelengths, with a little horizontal fibre."""
    w = rng.normal(0, 1, (n, n))
    fy = np.fft.fftfreq(n)[:, None]
    fx = np.fft.fftfreq(n)[None, :]
    fr = np.sqrt(fx * fx + (1.35 * fy) ** 2)
    band = np.exp(-(((fr - 0.2) / 0.13) ** 2)) + 0.5 * np.exp(-(((fr - 0.035) / 0.03) ** 2))
    band[0, 0] = 0
    g = np.real(np.fft.ifft2(np.fft.fft2(w) * band))
    return g


def edge_profile(rng, width=1200, height=14, step=4):
    """How far the paint reaches down along a brushed edge. Periodic over the width."""
    x = np.arange(0, width, step)
    y = np.zeros(len(x))
    for wave, amp in ((400, 1.3), (240, 1.0), (120, 0.9), (60, 0.7), (30, 0.45), (15, 0.3)):
        y += amp * np.sin(2 * np.pi * x / wave + rng.uniform(0, 2 * np.pi))
    y = height * 0.5 + y
    for _ in range(26):
        c = rng.uniform(0, width)
        w = rng.uniform(3, 9)
        a = rng.uniform(2.2, 5.5) * rng.choice([1, 1, 1, -0.7])
        d = (x - c + width / 2) % width - width / 2
        y += a * np.exp(-((d / w) ** 2))
    return x, np.clip(y, 2.5, height - 0.4)


def edge_svg(rng, width=1200, height=14, step=4):
    x, y = edge_profile(rng, width, height, step)
    x = np.append(x, width)
    y = np.append(y, y[0])
    d = [f"M0 0H{width}V{y[-1]:.1f}"]
    for i in range(len(x) - 2, 0, -1):
        mx, my = (x[i] + x[i - 1]) / 2, (y[i] + y[i - 1]) / 2
        d.append(f"Q{x[i]:g} {y[i]:.1f} {mx:g} {my:.1f}")
    d.append(f"L0 {y[0]:.1f}Z")
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" preserveAspectRatio="none">'
        f'<path d="{"".join(d)}"/></svg>\n'
    )


def stroke_svg(rng, width=64, height=8):
    """A short brush mark: round where it lands, frayed where it lifts."""
    n = 17
    x = np.linspace(0, width, n)
    env = np.sin(np.pi * np.clip(x / width, 0, 1) ** 0.6) ** 0.5
    top = height / 2 - env * (height / 2 - 0.6) + rng.uniform(-0.35, 0.35, n)
    bot = height / 2 + env * (height / 2 - 0.9) + rng.uniform(-0.35, 0.35, n)
    top[0] = bot[0] = height / 2
    top[-1], bot[-1] = height * 0.38, height * 0.6
    pts = [f"M{x[0]:.1f} {top[0]:.1f}"]
    pts += [f"L{a:.1f} {b:.1f}" for a, b in zip(x[1:], top[1:])]
    pts += [f"L{a:.1f} {b:.1f}" for a, b in zip(x[::-1], bot[::-1])]
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" preserveAspectRatio="none">'
        f'<path d="{"".join(pts)}Z" stroke="#000" stroke-width="1" stroke-linejoin="round"/></svg>\n'
    )


def motif(rng, n=256):
    """Three short strokes of flat, matte paint, each frayed where the brush lifted. Transparent around the paint."""
    col = np.zeros((n, n, 3))
    alpha = np.zeros((n, n))
    yy, xx = np.mgrid[0:n, 0:n] + 0.5

    def dab(cx, cy, length, width, ang, colour):
        ca, sa = np.cos(ang), np.sin(ang)
        u = ((xx - cx) * ca + (yy - cy) * sa) / (length / 2)
        v = (-(xx - cx) * sa + (yy - cy) * ca) / (width / 2)
        nb = 17
        bristle = smooth1d(rng.normal(0, 1, nb), 1)
        bristle /= np.abs(bristle).max()
        dry = rng.uniform(0, 1, nb) ** 1.6
        bi = np.clip((v + 1) / 2 * (nb - 1), 0, nb - 1)
        b0 = np.floor(bi).astype(int)
        b1 = np.minimum(b0 + 1, nb - 1)
        f = smoothstep(bi - b0)
        streak = bristle[b0] * (1 - f) + bristle[b1] * f
        lift = 1 - 0.42 * (dry[b0] * (1 - f) + dry[b1] * f)
        side = smoothstep((1 - np.abs(v) * (1 + 0.05 * np.sin(5 * u + 9 * bristle[0]))) / 0.07)
        start = smoothstep((u + 1 - 0.22 * v * v) / 0.05)
        end = smoothstep((lift - u) / 0.05)
        c = side * start * end
        paint = rgb(colour)[None, None, :] * (1 + 0.07 * streak * smoothstep((u + 1) / 0.9))[..., None]
        total = alpha * (1 - c) + c
        col[:] = (col * (alpha * (1 - c))[..., None] + paint * c[..., None]) / np.maximum(total, 1e-6)[..., None]
        alpha[:] = total

    dab(140, 156, 150, 46, -0.30, "#b4532a")
    dab(122, 118, 176, 50, -0.34, "#a6b96c")
    dab(134, 80, 160, 52, -0.27, "#fbb927")
    ys, xs = np.nonzero(alpha > 0.02)
    shift = (n - 1 - ys.max() - ys.min()) // 2, (n - 1 - xs.max() - xs.min()) // 2
    rgba = np.roll(np.dstack([np.clip(col, 0, 1), np.clip(alpha, 0, 1)]), shift, axis=(0, 1))
    return Image.fromarray(np.round(rgba * 255).astype(np.uint8), "RGBA")


def seam(img):
    """The step across the wrap of a tile, as a multiple of the usual step between neighbours. About 1 is seamless."""
    a = np.asarray(img.convert("L"), dtype=float)
    inside = (np.abs(np.diff(a, axis=0)).mean() + np.abs(np.diff(a, axis=1)).mean()) / 2
    wrap = (np.abs(a[0] - a[-1]).mean() + np.abs(a[:, 0] - a[:, -1]).mean()) / 2
    return wrap / inside


def spread(img):
    """How far apart the lightest and darkest of a tile are, as a contrast ratio (1st to 99th percentile)."""
    a = np.asarray(img.convert("RGB"), dtype=float) / 255
    a = np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)
    lum = np.percentile(a @ np.array([0.2126, 0.7152, 0.0722]), [1, 99])
    return (lum[1] + 0.05) / (lum[0] + 0.05)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    rng = np.random.default_rng(SEED)

    shade = relief(impasto_height(rng))
    baked(shade, 0.36, GROUND).save(OUT / "ground.webp", quality=96, method=6)
    night = np.where(shade > 0, shade * 0.5, shade * 1.25)
    baked(night, 0.23, GROUND_NIGHT).save(OUT / "ground-night.webp", quality=96, method=6)

    g = grain(rng)
    baked(g, 0.2, BAND).save(OUT / "paper.webp", quality=100, method=6)
    baked(np.where(g > 0, g * 0.4, g * 0.8), 0.07, BAND_NIGHT).save(OUT / "paper-night.webp", quality=100, method=6)

    (OUT / "edge.svg").write_text(edge_svg(rng))
    (OUT / "stroke.svg").write_text(stroke_svg(rng))

    small = relief(impasto_height(np.random.default_rng(SEED + 1), 160, 40, 0.3))
    Image.fromarray(to_gray(small, 0.36), "L").save(OUT / "daub.webp", quality=84, method=6)

    motif(np.random.default_rng(SEED + 2)).save(OUT / "motif.webp", quality=84, method=6)

    for name in ("ground.webp", "ground-night.webp", "paper.webp", "paper-night.webp", "daub.webp", "motif.webp", "edge.svg", "stroke.svg"):
        p = OUT / name
        note = ""
        if name.endswith(".webp") and name != "motif.webp":
            im = Image.open(p)
            mean = np.asarray(im.convert("RGB"), dtype=float).mean(axis=(0, 1))
            note = f"  mean #{''.join(f'{int(round(v)):02x}' for v in mean)}  spread {spread(im):.2f}:1  seam {seam(im):.2f}"
        print(f"{name:20s} {p.stat().st_size:6d} bytes{note}")


if __name__ == "__main__":
    main()
