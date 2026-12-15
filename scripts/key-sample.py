#!/usr/bin/env python3
"""
Cut a keypress sample pack out of a recording of someone typing.

One sample played over and over does not sound like typing, it sounds like a
loop — the ear picks up the repetition within a couple of seconds. Real keyboard
sound packs ship several recordings of the same switch and choose between them.

This finds the individual presses in a recording, keeps the cleanest few, and
lays them end to end in one file at equal spacing. The player fetches that once
and plays a random slot per keystroke: `buffer.duration / variations` gives the
slot length, so the file describes itself and nothing has to be hardcoded.

Usage:
  python3 scripts/key-sample.py IN.wav public/audio/keys.wav [n]
"""

import sys
import wave
import numpy as np

SLOT = 0.07        # seconds per variation. Presses here decay in ~30ms.
PRE = 0.003        # keep a little air before the transient
PEAK = 0.85        # normalise each press to this
FADE_OUT = 0.012
GAP_MIN = 0.06     # minimum spacing between detected presses


def read(path):
    w = wave.open(path, 'rb')
    sr = w.getframerate()
    ch = w.getnchannels()
    a = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16)
    a = a.reshape(-1, ch).astype(np.float64) / 32768.0
    return a.mean(axis=1), sr


def onsets_of(x, sr):
    win = max(1, int(sr * 0.002))
    env = np.sqrt(np.convolve(x ** 2, np.ones(win) / win, mode='same'))
    thr = env.max() * 0.18
    out, i, gap = [], 0, int(sr * GAP_MIN)
    while i < len(env):
        if env[i] > thr:
            out.append(i)
            i += gap
        else:
            i += 1
    return out


def main(src, dst, want=5):
    x, sr = read(src)
    slot_n = int(sr * SLOT)
    fade_n = int(sr * FADE_OUT)

    presses = []
    for o in onsets_of(x, sr):
        start = max(0, o - int(sr * PRE))
        seg = x[start:start + slot_n]
        if len(seg) < slot_n:
            continue
        pk = np.abs(seg).max()
        if pk < 0.2:                      # too faint to carry
            continue
        seg = seg * (PEAK / pk)
        seg[-fade_n:] *= np.linspace(1, 0, fade_n)   # no click at the seam
        seg[:24] *= np.linspace(0, 1, 24)
        # brightness, so the pack can be spread rather than five of the same
        sp = np.abs(np.fft.rfft(seg * np.hanning(len(seg))))
        fr = np.fft.rfftfreq(len(seg), 1 / sr)
        presses.append((float((fr * sp).sum() / sp.sum()), seg))

    presses.sort(key=lambda p: p[0])

    # Throw out strays. A recording of typing usually contains one or two
    # presses that are not the same sound — a spacebar, a stem catching, a
    # thumb on the case. Keeping one would mean every fifth keystroke sounds
    # like a different keyboard, which is worse than no variation at all.
    if len(presses) >= 4:
        med = float(np.median([c for c, _ in presses]))
        presses = [p for p in presses if p[0] <= med * 1.45]

    if len(presses) > want:                # spread across the brightness range
        idx = np.linspace(0, len(presses) - 1, want).round().astype(int)
        presses = [presses[i] for i in idx]

    out = np.concatenate([p[1] for p in presses])
    w = wave.open(dst, 'wb')
    w.setnchannels(1)
    w.setsampwidth(2)
    w.setframerate(sr)
    w.writeframes((np.clip(out, -1, 1) * 32767).astype(np.int16).tobytes())
    w.close()

    import os
    print(f"{len(presses)} variations, {SLOT*1000:.0f}ms each -> {dst} "
          f"({os.path.getsize(dst)/1024:.0f} KB)")
    print("centroids: " + ", ".join(f"{c:.0f}Hz" for c, _ in presses))


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 5)
