#!/usr/bin/env python3
"""
Generates the reader's built-in backdrops.

These are the surfaces the book is shown resting on, so they are deliberately
*not* photographs: a photograph behind a book competes with it, and a stock
image would drag a licence into an app whose whole promise is that everything
is local. They are synthesised — a colour ramp, fractal noise, a vignette, and
for the wood a directional grain — which keeps them small, tileable in spirit,
and ours.

Run from the project root:

    python3 scripts/make-backdrops.py

Writes 1024x640 PNGs to a temp dir and encodes them to WebP in
src/assets/backdrops/. Needs `cwebp` (brew install webp) — or an ffmpeg built
with libwebp, which it falls back to. Nothing else.
"""

import math
import os
import random
import shutil
import struct
import subprocess
import sys
import tempfile
import zlib

W, H = 1024, 640
OUT = os.path.join(os.path.dirname(__file__), '..', 'src', 'assets', 'backdrops')


# ---------------------------------------------------------------- noise ----

def lattice(cols, rows, seed):
    """A grid of random values in 0..1, wrapped so sampling never runs off it."""
    rnd = random.Random(seed)
    g = [[rnd.random() for _ in range(cols + 1)] for _ in range(rows + 1)]
    for r in range(rows + 1):
        g[r][cols] = g[r][0]
    for c in range(cols + 1):
        g[rows][c] = g[0][c]
    return g


def smooth(t):
    return t * t * (3 - 2 * t)


def value_noise(g, cols, rows, u, v):
    """Bilinear value noise at (u, v) in 0..1, over a `cols`x`rows` lattice."""
    x, y = u * cols, v * rows
    # Clamped one cell short of the edge: at u == 1 exactly, x0 would land on
    # the wrap column and x0 + 1 would run off the end of the row.
    x0 = min(int(x), cols - 1)
    y0 = min(int(y), rows - 1)
    fx, fy = smooth(x - x0), smooth(y - y0)
    a = g[y0][x0] + (g[y0][x0 + 1] - g[y0][x0]) * fx
    b = g[y0 + 1][x0] + (g[y0 + 1][x0 + 1] - g[y0 + 1][x0]) * fx
    return a + (b - a) * fy


def fbm_field(octaves, seed, aspect=1.0):
    """
    Returns a function (u, v) -> 0..1 summing several octaves of value noise.

    `aspect` stretches the lattice horizontally, which is how wood grain gets
    its long streaks out of the same isotropic noise everything else uses.
    """
    layers = []
    amp, total = 1.0, 0.0
    for i in range(octaves):
        cols = max(2, int(4 * (2 ** i) * aspect))
        rows = max(2, int(4 * (2 ** i)))
        layers.append((lattice(cols, rows, seed + i * 97), cols, rows, amp))
        total += amp
        amp *= 0.5

    def sample(u, v):
        s = 0.0
        for g, cols, rows, a in layers:
            s += value_noise(g, cols, rows, u, v) * a
        return s / total

    return sample


# ------------------------------------------------------------------ png ----

def write_png(path, pixels):
    raw = bytearray()
    stride = W * 3
    for y in range(H):
        raw.append(0)  # filter: none
        raw += pixels[y * stride:(y + 1) * stride]

    def chunk(tag, data):
        c = struct.pack('>I', len(data)) + tag + data
        return c + struct.pack('>I', zlib.crc32(tag + data) & 0xFFFFFFFF)

    with open(path, 'wb') as f:
        f.write(b'\x89PNG\r\n\x1a\n')
        f.write(chunk(b'IHDR', struct.pack('>IIBBBBB', W, H, 8, 2, 0, 0, 0)))
        f.write(chunk(b'IDAT', zlib.compress(bytes(raw), 9)))
        f.write(chunk(b'IEND', b''))


def clamp8(v):
    return 0 if v < 0 else (255 if v > 255 else int(v))


def render(shade):
    """Runs `shade(u, v) -> (r, g, b)` over the canvas, in 0..1 colour."""
    buf = bytearray(W * H * 3)
    i = 0
    for y in range(H):
        v = y / (H - 1)
        for x in range(W):
            r, g, b = shade(x / (W - 1), v)
            buf[i] = clamp8(r * 255)
            buf[i + 1] = clamp8(g * 255)
            buf[i + 2] = clamp8(b * 255)
            i += 3
    return buf


def vignette(u, v, strength=0.55, radius=0.78):
    """1 at the centre, falling off toward the corners."""
    dx, dy = (u - 0.5) * 1.06, (v - 0.5) * 1.28
    d = math.sqrt(dx * dx + dy * dy) / radius
    return 1.0 - strength * smooth(min(1.0, max(0.0, d)))


def mix(a, b, t):
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))


# -------------------------------------------------------------- designs ----

def walnut():
    """Dark oiled wood. The default: warm, low-contrast, and it makes paper glow."""
    grain = fbm_field(5, 11, aspect=0.06)   # stretched wide into long streaks
    fleck = fbm_field(4, 71, aspect=1.0)
    dark = (0.129, 0.086, 0.059)
    light = (0.286, 0.196, 0.129)

    def shade(u, v):
        # Growth lines. The phase is dominated by v, not by the noise: driving
        # it from the noise alone gives closed contours, and a plank full of
        # concentric loops reads as a knot or a ripple in water, not as a board.
        # The noise only *warps* the lines, which is what real grain does.
        n = grain(u, v)
        rings = abs(math.sin(v * 21.0 + n * 6.5)) ** 0.75
        t = 0.34 + 0.44 * rings + 0.2 * fleck(u, v)
        c = mix(dark, light, min(1.0, t))
        k = vignette(u, v, 0.5)
        # A soft warm pool of light overhead, as if from a reading lamp.
        lamp = math.exp(-(((u - 0.5) / 0.62) ** 2 + ((v - 0.16) / 0.85) ** 2)) * 0.13
        return tuple(min(1.0, ch * k + lamp) for ch in c)

    return shade


def linen():
    """Pale woven cloth, for reading in daylight."""
    weave = fbm_field(4, 23)
    base = (0.898, 0.871, 0.816)
    deep = (0.796, 0.761, 0.694)

    def shade(u, v):
        # Two crossed sine trains are the weave; the noise keeps it from
        # reading as a moire pattern.
        warp = math.sin(u * W * 0.55) * 0.5 + 0.5
        weft = math.sin(v * H * 0.55) * 0.5 + 0.5
        t = 0.42 + 0.2 * (warp * weft) + 0.38 * weave(u, v)
        c = mix(deep, base, min(1.0, t))
        return tuple(ch * vignette(u, v, 0.3, 0.9) for ch in c)

    return shade


def slate():
    """Cool dark stone. The quietest of the four — it disappears behind the book."""
    mottle = fbm_field(5, 41)
    dark = (0.078, 0.082, 0.094)
    light = (0.184, 0.192, 0.212)

    def shade(u, v):
        t = 0.25 + 0.75 * mottle(u, v) ** 1.4
        c = mix(dark, light, t)
        return tuple(ch * vignette(u, v, 0.58, 0.82) for ch in c)

    return shade


def dusk():
    """A deep indigo wash with a low bloom, for reading at night."""
    cloud = fbm_field(4, 59)
    top = (0.055, 0.055, 0.098)
    bottom = (0.129, 0.098, 0.145)

    def shade(u, v):
        c = mix(top, bottom, smooth(v))
        # Bloom low and centred, so the book sits in front of a light source
        # rather than on top of an evenly lit field.
        glow = math.exp(-(((u - 0.5) / 0.5) ** 2 + ((v - 0.72) / 0.42) ** 2)) * 0.3
        c = tuple(ch + glow * g for ch, g in zip(c, (0.55, 0.42, 0.62)))
        c = tuple(ch * (0.9 + 0.2 * cloud(u, v)) for ch in c)
        return tuple(ch * vignette(u, v, 0.42, 0.9) for ch in c)

    return shade


DESIGNS = {
    'walnut': walnut,
    'linen': linen,
    'slate': slate,
    'dusk': dusk,
}


def encode(png, webp):
    """PNG -> WebP. These are smooth fields, so lossy at q80 is indistinguishable."""
    if shutil.which('cwebp'):
        subprocess.run(['cwebp', '-quiet', '-q', '80', '-m', '6', png, '-o', webp], check=True)
        return
    if shutil.which('ffmpeg'):
        subprocess.run(
            ['ffmpeg', '-v', 'error', '-y', '-i', png,
             '-c:v', 'libwebp', '-quality', '80', '-compression_level', '6', webp],
            check=True,
        )
        return
    raise SystemExit('needs cwebp (brew install webp) or an ffmpeg with libwebp')


def main():
    os.makedirs(OUT, exist_ok=True)
    tmp = tempfile.mkdtemp()
    for name, make in DESIGNS.items():
        print(f'  rendering {name}…', flush=True)
        png = os.path.join(tmp, f'{name}.png')
        write_png(png, render(make()))
        webp = os.path.join(OUT, f'{name}.webp')
        encode(png, webp)
        print(f'    -> {webp} ({os.path.getsize(webp) // 1024}KB)')
    return 0


if __name__ == '__main__':
    sys.exit(main())
