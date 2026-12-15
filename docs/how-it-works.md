# How it works

This is for anyone who wants to change more than
[`letter.config.ts`](../letter.config.ts).

```
letter.config.ts                    ← the letter, song, background (edit this)
src/content/letter.ts               reads the config; keypress sound settings
src/lib/typewriter.ts               the pacing engine
src/lib/audio.ts                    music, analyser, keypress sound
src/components/LetterExperience.tsx the whole page
src/components/Letter.module.css    every visual value, in one place
src/app/globals.css                 fonts and colour tokens
scripts/                            optional tools for photos, paper, key sounds
public/                             fonts, textures, audio, your files (served)
```

It's a Next.js site with `output: 'export'`, so `npm run build` writes plain
static files to `out/` that any static host can serve. It needs no environment
variables or server. On Netlify or Cloudflare Pages, set the build command to
`npm run build` and the output folder to `out`.

To run it on your computer, with [Node.js](https://nodejs.org) 20 or newer:

```bash
npm install
```

```bash
npm run dev
```

Then open http://localhost:3000. Changes show up as you save.

---

## Pacing

`typing.speed` and `typing.pauses` in the config do different things on purpose.
`pauses` scales only the stops after a comma, a full stop or a paragraph break,
and leaves the keystrokes alone. Slower keystrokes make the typing look
laboured, while longer pauses make the writer look like they're thinking between
phrases.

The rest of the curve (the jitter, the occasional quick run at a phrase, the
longer beat after a full stop than a comma) lives in
[`src/lib/typewriter.ts`](../src/lib/typewriter.ts).

It runs on `requestAnimationFrame` against a wall clock rather than a chain of
`setTimeout`s, and React only re-renders when a whole paragraph lands; the
paragraph being typed is written straight to a DOM node. That's about 20
renders per letter instead of one per character. Catch-up after a stall (a
throttled phone, a backgrounded tab) is capped rather than thrown away, so a slow
phone doesn't drop to one character per frame.

## The paper

Every paragraph is in the layout from the first frame; the ones not yet typed
are `visibility: hidden`, so they hold their space without showing. The sheet is
its final height from the start, so the folds, mottle and fibre stay put while
you read.

The same trick runs inside the paragraph being typed: the untyped remainder sits
right after the cursor, invisible, so line breaks match the finished paragraph
and no line ever reflows. The cursor has a negative right margin to cancel its
own width for the same reason.

The sheet's proportions set its minimum size. A letter that fits gets a sheet
that shape, and a longer one makes the sheet taller so nothing gets cut off.
Type is sized from the sheet's width (`cqw`), so the letter breaks into the same
lines at every screen size.

The surface is a seamless tile baked by
[`scripts/paper-texture.py`](../scripts/paper-texture.py) (needs `pillow` and
`numpy`):

```bash
python3 scripts/paper-texture.py public/textures/paper.png
```

The tile has directional fibre at three scales, filtered in the frequency domain
so it wraps seamlessly, plus sparse darker specks and soft mottle. `DEPTH` at the
top of the script sets how much fibre; past about 0.10 it looks like woodgrain.

## Music

The song is routed through a Web Audio `AnalyserNode` on its way to the
speakers, and that drives the 13 bars in the player. The bands are spaced
logarithmically, roughly how the ear divides pitch, so they follow the song
instead of piling up in the treble.

With no song file, `src/lib/audio.ts` synthesizes a slow four-voice pad instead.

The page tries to autoplay, and when the browser refuses (it usually does on a
cold open), the next tap anywhere starts the music. Typing doesn't start until
the music is playing.

The song is only downloaded once play starts (`preload="none"`). To shrink a
big file, [ffmpeg](https://ffmpeg.org) does it in one line (~128 kbps, tags and
embedded cover art stripped):

```bash
ffmpeg -i "IN.mp3" -vn -map_metadata -1 -codec:a libmp3lame -q:a 5 -ar 44100 "public/audio/our-song.mp3"
```

The song file must live in `public/audio/`. A song hosted on another website
would play silently, because browsers don't let a page analyse audio from
another site.

## The keypress

[`public/audio/keys.wav`](../public/audio/keys.wav) holds several recordings of
one key, laid end to end. Each keystroke plays one at random, so the clicks
don't repeat like a loop. Settings are in
[`src/content/letter.ts`](../src/content/letter.ts):

```ts
keySoundSrc: '/audio/keys.wav',  // '' synthesizes a click instead
keySoundVariations: 5,           // how many recordings are in the file
keyClick: 8,                     // dB of treble lift: 0 = as recorded, 12 = very clicky
```

To cut your own pack from a recording of someone typing:

```bash
python3 scripts/key-sample.py IN.wav public/audio/keys.wav 5
```

It finds the presses, normalizes them, throws out strays (a spacebar, a
different-sounding key), and writes the rest end to end. Keep each one under
~80 ms, or at typing speed they blur into a drone.

## The background

The photo is shown with `background-size: cover`, so on a screen that's a
different shape from the photo only part of it shows; `background.position`
picks which part. `opacity` on `.backdrop` in `Letter.module.css` controls how
strongly it shows over the colour.

For a treated look, [`scripts/dither-bg.py`](../scripts/dither-bg.py) resizes a
photo and lifts its midtones (`GAMMA`, retuned per photo), and can also turn it
into an ordered-dither halftone:

```bash
python3 scripts/dither-bg.py PHOTO.jpg public/background/photo.jpg plain
```

Drop `plain` for the dithered PNG version.

### The grain

A small WebGL fragment shader draws the moving film grain over the background.
A PNG of the same noise would be about 2 MB. It renders at half
resolution, is capped at 30 fps and stops while the tab is hidden. Without
WebGL, or with reduced motion on, it's painted once and left still. `opacity`
on `.grain` sets how much.

## The font

TT2020 Style E carries several cuts of every character and rotates them through
the OpenType `calt` feature, which is why no two `e`s look the same. The
included file is a Latin subset (about 200 KB) with all the alternates kept.
Characters outside it fall back to Courier Prime, then to the system's fonts.
All fonts are self-hosted, so nothing is fetched from Google on load.

## Security and privacy

[`vercel.json`](../vercel.json) (Vercel) and
[`public/_headers`](../public/_headers) (Netlify, Cloudflare Pages) send the
same security headers with every page and file. If you change one, change the
other.

- The Content Security Policy only lets the page load scripts, styles, fonts,
  images and audio from your own site, and `frame-ancestors 'none'` stops other
  sites from showing the letter inside a frame. If you ever want to load
  something from another website, add that site to the matching rule.
- `X-Robots-Tag: noindex` asks search engines to skip the page and every file,
  including the photo and the song.
- `Referrer-Policy: no-referrer` keeps the letter's address out of any request
  the browser makes.

`npm run build` finishes by running
[`scripts/clean-photos.mjs`](../scripts/clean-photos.mjs). It re-saves each
published photo in `out/background/` without its metadata (GPS location, date,
phone model), turned the right way up and no larger than 2000px. The files in
`public/background/` are not changed.

## Reduced motion

With `prefers-reduced-motion: reduce`, the whole letter appears at once, with no
typing, cursor blink or moving visualizer. The full text is also in the
page from the first paint in a visually hidden block, so screen readers never
wait for the animation.
