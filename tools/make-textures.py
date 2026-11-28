#!/usr/bin/env python3
"""Paints the textures of the interface into src/assets/paint/.

  impasto.webp        640 px tile of brush-stroke relief, mid gray where the paint is flat; laid over a flat
                      colour with background-blend-mode: soft-light
  impasto-night.webp  the same relief with the lights held back, for the night grounds
  grain.webp          256 px tile of paper grain, used the same way
  grain-night.webp    the grain with the lights held back
  edge-a.svg, edge-b.svg   1200 px wide masks with a brushed lower edge, for the header and the sheet
  stroke.svg          one short brush mark, the mask of the selected tab's underline
  motif.webp          the small sun over a hill of the empty stage

Everything is drawn from a fixed seed, so a run gives the same files. Needs numpy and Pillow.

  python3 tools/make-textures.py
"""
from pathlib import Path

import numpy as np
from PIL import Image

OUT = Path(__file__).resolve().parent.parent / "src" / "assets" / "paint"
SEED = 20261128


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


def stroke(rng, cx, cy, ang, length, width, curve, streaks=False):
    """One brush stroke in its own window: returns (ys, xs, height, cover), and the bristle streaks when asked.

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
    if streaks:
        return ys, xs, height, cover, br
    return ys, xs, height, cover


def relief(height, light=(-0.62, -0.78), gain=1.0):
    """Shade a periodic height field from the upper left. 0 is flat."""
    h = blur(height, 1)
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / 2
    gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / 2
    return -(gx * light[0] + gy * light[1]) * gain


def impasto_height(rng, n=640, count=340):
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
        length = rng.uniform(90, 230)
        width = rng.uniform(26, 58)
        curve = rng.normal(0, 0.0016)
        ys, xs, sh, cover = stroke(rng, cx, cy, ang, length, width, curve)
        win = np.ix_(ys % n, xs % n)
        h[win] = h[win] * (1 - cover) + (sh + rng.uniform(-0.1, 0.1)) * cover
    return h


def to_gray(a, amp):
    """Signed relief to an 8-bit tile whose mean is exactly mid gray, with the extremes rolled off."""
    a = a - a.mean()
    a = np.tanh(a / (2.2 * a.std())) * amp
    a = a - a.mean()
    return np.clip(np.round(127.5 + 127.5 * a), 0, 255).astype(np.uint8)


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


def motif(rng, n=300):
    """A sun over a hill in a few dozen thick strokes, lit like the relief. Transparent around the paint."""
    col = np.zeros((n, n, 3))
    alpha = np.zeros((n, n))
    h = np.zeros((n, n))

    def dab(cx, cy, ang, length, width, rgb, curve=0.0):
        ys, xs, sh, cover, streak = stroke(rng, cx, cy, ang, length, width, curve, streaks=True)
        ok = np.ix_((ys >= 0) & (ys < n), (xs >= 0) & (xs < n))
        win = np.ix_(ys[(ys >= 0) & (ys < n)], xs[(xs >= 0) & (xs < n)])
        c = cover[ok]
        tone = np.array(rgb) / 255 * rng.uniform(0.95, 1.05)
        paint = tone[None, None, :] * (1 + 0.09 * streak[ok])[..., None]
        col[win] = col[win] * (1 - c[..., None]) + paint * c[..., None]
        alpha[win] = alpha[win] * (1 - c) + c
        h[win] = h[win] * (1 - c) + sh[ok] * c

    sun, sun_pale, sun_deep = (251, 185, 39), (251, 207, 91), (244, 164, 1)
    sage, sage_deep, forest, forest_deep = (166, 185, 108), (104, 133, 67), (30, 81, 65), (17, 61, 46)

    def hill(x, top, at, spread):
        return top - 46 * np.exp(-(((x - at) / spread) ** 2))

    for x in np.linspace(52, 226, 8):
        for row, tint in enumerate((sage, sage, sage_deep, sage_deep)):
            xx = x + rng.uniform(-10, 10)
            y = hill(xx, 196, 120, 95) + 10 + row * 15 + rng.uniform(-3, 3)
            slope = (hill(xx + 6, 196, 120, 95) - hill(xx - 6, 196, 120, 95)) / 12
            dab(xx, y, np.arctan(slope) + rng.normal(0, 0.08), rng.uniform(62, 86), rng.uniform(19, 25), tint, rng.normal(0, 0.0012))
    for x in np.linspace(156, 240, 5):
        for row, tint in enumerate((forest, forest, forest_deep)):
            xx = x + rng.uniform(-8, 8)
            y = hill(xx, 244, 250, 90) + 6 + row * 14 + rng.uniform(-3, 3)
            slope = (hill(xx + 6, 244, 250, 90) - hill(xx - 6, 244, 250, 90)) / 12
            dab(xx, y, np.arctan(slope) + rng.normal(0, 0.08), rng.uniform(58, 80), rng.uniform(18, 23), tint, rng.normal(0, 0.0012))
    sx, sy = 186, 84
    for radius, count, tints in ((27, 9, (sun_deep, sun)), (14, 6, (sun, sun_pale)), (3, 2, (sun_pale,))):
        for i in range(count):
            a = 2 * np.pi * (i + rng.uniform(-0.2, 0.2)) / count
            cx, cy = sx + radius * np.cos(a), sy + radius * np.sin(a)
            tint = tints[int(rng.integers(0, len(tints)))]
            dab(cx, cy, a + np.pi / 2, rng.uniform(32, 40), rng.uniform(17, 21), tint, 1 / max(radius * 2.4, 20))
    hb = blur(h, 2)
    gx = (np.roll(hb, -1, 1) - np.roll(hb, 1, 1)) / 2
    gy = (np.roll(hb, -1, 0) - np.roll(hb, 1, 0)) / 2
    shade = np.clip(0.62 * gx + 0.78 * gy, -0.12, 0.12)
    lit = np.clip(col * (1 + 2.2 * shade[..., None]), 0, 1)
    rgba = np.dstack([lit, np.clip(alpha, 0, 1)])
    return Image.fromarray(np.round(rgba * 255).astype(np.uint8), "RGBA")


def seam(img):
    """The step across the wrap of a tile, as a multiple of the usual step between neighbours. About 1 is seamless."""
    a = np.asarray(img.convert("L"), dtype=float)
    inside = (np.abs(np.diff(a, axis=0)).mean() + np.abs(np.diff(a, axis=1)).mean()) / 2
    wrap = (np.abs(a[0] - a[-1]).mean() + np.abs(a[:, 0] - a[:, -1]).mean()) / 2
    return wrap / inside


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    rng = np.random.default_rng(SEED)

    shade = relief(impasto_height(rng))
    Image.fromarray(to_gray(shade, 0.36), "L").save(OUT / "impasto.webp", quality=88, method=6)
    night = np.where(shade > 0, shade * 0.5, shade * 1.25)
    Image.fromarray(to_gray(night, 0.34), "L").save(OUT / "impasto-night.webp", quality=88, method=6)

    g = grain(rng)
    Image.fromarray(to_gray(g, 0.2), "L").save(OUT / "grain.webp", quality=85, method=6)
    Image.fromarray(to_gray(np.where(g > 0, g * 0.4, g * 0.8), 0.07), "L").save(OUT / "grain-night.webp", quality=85, method=6)

    (OUT / "edge-a.svg").write_text(edge_svg(rng))
    (OUT / "edge-b.svg").write_text(edge_svg(rng))
    (OUT / "stroke.svg").write_text(stroke_svg(rng))

    motif(rng).save(OUT / "motif.webp", quality=80, method=6)

    for name in ("impasto.webp", "impasto-night.webp", "grain.webp", "grain-night.webp", "motif.webp", "edge-a.svg", "edge-b.svg", "stroke.svg"):
        p = OUT / name
        note = ""
        if "impasto" in name or "grain" in name:
            im = Image.open(p)
            g = np.asarray(im.convert("L"), dtype=float)
            note = f"  mean {g.mean():.1f}  range {g.min():.0f}-{g.max():.0f}  seam {seam(im):.2f}"
        print(f"{name:20s} {p.stat().st_size:6d} bytes{note}")


if __name__ == "__main__":
    main()
