#!/usr/bin/env python3
"""
Turn a photograph into the dithered backdrop behind the letter.

Done at build time, not in the browser. A runtime dither would mean shipping the
full photo plus a canvas pass on the main thread during load — and the result is
identical every time, so there is no reason to compute it on a phone.

The dither is ordered (Bayer 8x8) rather than Floyd-Steinberg. Error diffusion
looks more photographic, but its noise is unstructured, which reads as dirt
behind text. A Bayer matrix lays down a regular screen — closer to newsprint
halftone — and it holds together when scaled up.

Each channel is dithered separately, so the photograph keeps its own colours.
An earlier version mapped everything onto a single warm ramp, which turned a
pink-and-blue dusk into brown sludge. Quantising per channel to LEVELS steps
gives at most LEVELS**3 colours — at 6 that is 216, so the PNG still comes out
indexed and small.

Pass `plain` as a third argument to skip the dithering and write a JPEG
instead — the tonal treatment is identical, but the photograph keeps its own
continuous tone, which is what you want when an animated grain is going over it.

Usage:
  python3 scripts/dither-bg.py PHOTO.jpg public/background/photo.png
  python3 scripts/dither-bg.py PHOTO.jpg public/background/photo.jpg plain

Then set `background.photo` in letter.config.ts to the new file's name.
"""

import os
import sys

import numpy as np
from PIL import Image, ImageOps

WIDTH = 650         # Dot pitch, and the main dial on this whole thing.
PLAIN_WIDTH = 950  # Used for `plain`: no dots to size, so this is a quality/weight
                   # call only. Animated grain over the top hides softness.
                    #
                    # The image is scaled up to cover the viewport, so a smaller
                    # source means bigger, more legible dots. At 1000 the screen
                    # all but disappears once the browser smooths it; at 650 it
                    # reads clearly as a halftone. Lower still for chunkier.
LEVELS = 6          # steps per channel. Lower = more visible dithering.
BRIGHTNESS = 1.10   # overall lift
GAMMA = 0.60        # <1 opens up the midtones and shadows. This is the dial
                    # that actually makes a dusk photograph read as bright;
                    # BRIGHTNESS alone just clips the sky and leaves the dark
                    # parts as dark as they were.
                    #
                    # Retune this per photograph — it depends entirely on how
                    # the original was exposed. A dusk landscape wanted 0.78;
                    # a night city 0.60. Below about 0.5 a night sky goes flat
                    # grey and stops reading as night at all.
CONTRAST = 1.04     # mild S-curve so the screen has something to bite on
SATURATION = 1.12   # dithering flattens colour slightly; this puts it back

BAYER8 = np.array([
    [0, 32, 8, 40, 2, 34, 10, 42],
    [48, 16, 56, 24, 50, 18, 58, 26],
    [12, 44, 4, 36, 14, 46, 6, 38],
    [60, 28, 52, 20, 62, 30, 54, 22],
    [3, 35, 11, 43, 1, 33, 9, 41],
    [51, 19, 59, 27, 49, 17, 57, 25],
    [15, 47, 7, 39, 13, 45, 5, 37],
    [63, 31, 55, 23, 61, 29, 53, 21],
], dtype=np.float64) / 64.0


def main(src: str, dst: str, plain: bool = False) -> None:
    width = PLAIN_WIDTH if plain else WIDTH
    im = ImageOps.exif_transpose(Image.open(src)).convert("RGB")
    h = round(width * im.height / im.width)
    im = im.resize((width, h), Image.LANCZOS)

    a = np.asarray(im, dtype=np.float64) / 255.0

    a = np.clip(a * BRIGHTNESS, 0.0, 1.0)
    a = a ** GAMMA
    a = (a - 0.5) * CONTRAST + 0.5
    grey = a.mean(axis=2, keepdims=True)
    a = grey + (a - grey) * SATURATION
    a = np.clip(a, 0.0, 1.0)

    if plain:
        out = (a * 255.0).round().astype(np.uint8)
        Image.fromarray(out).save(dst, quality=76, optimize=True, progressive=True)
        print(f"{src} ({os.path.getsize(src)/1024:.0f} KB) -> {dst} "
              f"({os.path.getsize(dst)/1024:.0f} KB), {width}x{h}, continuous tone")
        print("  reminder: give each new version a new file name, "
              "or browsers will keep showing the old image")
        return

    # One threshold map, applied to all three channels.
    tile = np.tile(BAYER8, (h // 8 + 1, width // 8 + 1))[:h, :width][..., None]

    idx = np.floor(a * (LEVELS - 1) + (tile - 0.5))
    idx = np.clip(idx, 0, LEVELS - 1)
    out = (idx / (LEVELS - 1) * 255.0).round().astype(np.uint8)

    img = Image.fromarray(out)  # 3-channel uint8 infers RGB
    # dither=NONE: the quantisation already happened above, and letting Pillow
    # dither again would scribble over the Bayer screen.
    img = img.convert("P", palette=Image.Palette.ADAPTIVE, colors=256,
                      dither=Image.Dither.NONE)
    img.save(dst, optimize=True)

    print(f"{src} ({os.path.getsize(src)/1024:.0f} KB) -> {dst} "
          f"({os.path.getsize(dst)/1024:.0f} KB), {width}x{h}, "
          f"{LEVELS} levels/channel, {len(img.getcolors(1 << 16))} colours")
    print("  reminder: give each new version a new file name, "
          "or browsers will keep showing the old image")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2], plain=len(sys.argv) > 3 and sys.argv[3] == "plain")
