#!/usr/bin/env python3
"""
Bake the paper surface for the letter sheet.

The prototype drew white noise into a canvas at runtime. White noise is not what
paper looks like: real stock has fibres that lie in a direction (the way the pulp
ran on the machine), clumping at several scales, and occasional dark inclusions.
Flat random pixels read as television static laid over a colour.

This makes a seamless tile instead, filtered in the frequency domain — which is
where the seam comes from for free: an FFT treats the image as periodic, so
anything synthesised this way already wraps.

Usage:  python3 scripts/paper-texture.py public/textures/paper.png
"""

import sys
import numpy as np
from PIL import Image

N = 512          # tile size
SEED = 11
DEPTH = 0.06     # how far below white the darkest fibre sits. Paper is a
                 # whisper of texture; past ~0.10 it starts reading as woodgrain.
INCLUSIONS = 55  # specks of darker pulp


def band(rng, ax, ay, lo, hi):
    """One octave of seamless noise, stretched to give the fibre a direction."""
    F = np.fft.fft2(rng.normal(0, 1, (N, N)))
    fy = np.fft.fftfreq(N)[:, None]
    fx = np.fft.fftfreq(N)[None, :]
    r = np.sqrt((fx * ax) ** 2 + (fy * ay) ** 2)
    mask = ((r > lo) & (r < hi)).astype(np.float64)
    out = np.real(np.fft.ifft2(F * mask))
    s = out.std()
    return out / s if s else out


def main(dst: str) -> None:
    rng = np.random.default_rng(SEED)

    # Fibres: stretched hard on one axis so they read as strands, not blobs.
    # Only mildly stretched. Heavy anisotropy makes long continuous streaks,
    # which is grain in timber, not fibre in paper.
    fibre_fine = band(rng, 1.0, 2.3, 0.04, 0.34)
    fibre_soft = band(rng, 1.0, 1.7, 0.014, 0.07)
    # Clumping: near-isotropic, low frequency — the cloudiness held to the light.
    clump = band(rng, 1.0, 1.1, 0.004, 0.016)

    v = 0.52 * fibre_fine + 0.30 * fibre_soft + 0.38 * clump
    v = v / (np.abs(v).max() + 1e-9)

    # Specks of darker pulp, placed with wrap-around so the tile still joins.
    yy, xx = np.mgrid[0:N, 0:N]
    for _ in range(INCLUSIONS):
        cy, cx = rng.integers(0, N, 2)
        rad = rng.uniform(0.7, 2.4)
        dy = np.minimum(np.abs(yy - cy), N - np.abs(yy - cy))
        dx = np.minimum(np.abs(xx - cx), N - np.abs(xx - cx))
        v -= np.exp(-(dx * dx + dy * dy) / (2 * rad * rad)) * rng.uniform(0.15, 0.45)

    v = np.clip(v, -1.2, 1.2)
    v = (v - v.min()) / (v.max() - v.min())      # 0..1
    grey = 1.0 - DEPTH * (1.0 - v)               # sits just under white

    img = Image.fromarray((grey * 255).round().astype(np.uint8)).convert('L')
    img.save(dst, optimize=True)

    import os
    print(f"{dst}  {N}x{N}  {os.path.getsize(dst)/1024:.0f} KB  "
          f"range {grey.min():.3f}–{grey.max():.3f}")


if __name__ == '__main__':
    main(sys.argv[1])
