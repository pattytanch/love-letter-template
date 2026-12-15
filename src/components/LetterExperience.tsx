'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { background, letter, pageTitle, paragraphs } from '@/content/letter';
import { Typewriter } from '@/lib/typewriter';
import { LetterAudio } from '@/lib/audio';
import s from './Letter.module.css';

/**
 * How long the paper sits there before the first key strikes — two blinks of
 * the cursor on blank paper, which is the moment that says someone is about to
 * write to you.
 *
 * Measured from when the page is actually ready rather than from mount, so the
 * beat is a beat and not a progress bar: see `pageSettled`. Arriving here is
 * abrupt — a tag is tapped and a letter is suddenly on screen — and starting to
 * type into that gives the reader nothing to land on. The pause is the room to
 * look up, see the paper and the song, and be ready to be written to.
 */
const FIRST_KEY_MS = 2400;

/**
 * The same pause on a replay, shortened. They have already had the moment and
 * just asked for the letter again; making them wait out the full arrival a
 * second time reads as lag rather than intent.
 */
const REPLAY_KEY_MS = 700;

/**
 * How long the arrival beat is allowed to wait for the page to finish loading
 * before it starts the clock anyway. A phone on bad cellular should still get
 * its letter; it just gets one that starts typing over a still-loading
 * backdrop, which is better than a sheet that sits there looking broken.
 */
const READY_CAP_MS = 2500;

/**
 * How long to wait, once the page is ready, before nudging someone who hasn't
 * started the music yet. Typing is gated on the song actually sounding — see
 * `musicStartedRef` — so on a cold open where autoplay was refused, nothing
 * happens at all until they act. This is the difference between "broken" and
 * "waiting for you".
 */
const MUSIC_HINT_MS = 2200;

/**
 * Resolves when the page has stopped arriving: webfonts in, first paint done,
 * subresources loaded — or when `READY_CAP_MS` runs out, whichever comes first.
 *
 * Fonts are the one that really matters. The letter is set in Courier Prime,
 * self-hosted and `font-display: swap`, so typing that begins before the face
 * lands is typed in the fallback and then reflows mid-sentence — every line
 * rewrapping under the cursor. Waiting costs nothing on a warm load, where all
 * of this is already true and the promise resolves on the next tick.
 */
function pageSettled(): Promise<unknown> {
  if (typeof window === 'undefined') return Promise.resolve();

  const waits: Promise<unknown>[] = [];

  if (document.readyState !== 'complete') {
    waits.push(
      new Promise((resolve) => window.addEventListener('load', resolve, { once: true })),
    );
  }
  if (document.fonts?.ready) waits.push(document.fonts.ready.catch(() => undefined));

  return Promise.race([
    Promise.all(waits),
    new Promise((resolve) => window.setTimeout(resolve, READY_CAP_MS)),
  ]);
}

/**
 * Hidden by inline style rather than by a class.
 *
 * This block holds the whole letter so a screen reader never has to wait out
 * the animation. A class only hides it once the stylesheet has applied — and in
 * the window before that, every visitor sees the entire letter, then watches it
 * vanish and start typing. An inline style is in the HTML itself.
 */
const SR_ONLY: React.CSSProperties = {
  position: 'absolute',
  width: 1,
  height: 1,
  padding: 0,
  margin: -1,
  overflow: 'hidden',
  clipPath: 'inset(50%)',
  whiteSpace: 'nowrap',
  border: 0,
};

/* The transport glyphs are drawn, not typed. As characters — U+25B6 and
   U+2016 — they came from whatever fallback font happened to own them, with
   side bearings and a baseline nobody chose for a 30px circle, so both sat
   visibly off centre. As geometry they land where they are put.

   The triangle is balanced on its centroid rather than its bounding box: a
   right-pointing triangle centred by its box always reads too far right,
   because its mass is in the left half. Centroid x = (3.9 + 10.1 + 3.9) / 3
   = 5.97, i.e. the middle of the 12-unit box. */
const PLAY_GLYPH = (
  <svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true" focusable="false">
    <path d="M3.9 2.1 L10.1 6 L3.9 9.9 Z" fill="currentColor" />
  </svg>
);

const PAUSE_GLYPH = (
  <svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true" focusable="false">
    <rect x="3.1" y="2.2" width="2" height="7.6" rx="0.3" fill="currentColor" />
    <rect x="6.9" y="2.2" width="2" height="7.6" rx="0.3" fill="currentColor" />
  </svg>
);

/**
 * Runs before paint in the browser, and is a no-op during the prerender rather
 * than warning about it.
 */
const useBeforePaint = typeof window === 'undefined' ? useEffect : useLayoutEffect;

export default function LetterExperience() {
  const [completed, setCompleted] = useState(0);
  const [settled, setSettled] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [reduced, setReduced] = useState(false);
  /** A short nudge shown when the page has settled but nobody has started the music. */
  const [musicHint, setMusicHint] = useState(false);
  /** Bumped to start the letter over. */
  const [run, setRun] = useState(0);

  const liveRef = useRef<HTMLSpanElement>(null);
  const restRef = useRef<HTMLSpanElement>(null);

  const twRef = useRef<Typewriter | null>(null);
  const audioRef = useRef<LetterAudio | null>(null);
  /** Set once the person works the transport themselves; autoplay then stands down. */
  const tookOverRef = useRef(false);
  const settledRef = useRef(false);
  /** Whether the page should keep the cursor in view as it types. */
  const followRef = useRef(true);
  const lastFollow = useRef(0);
  /**
   * Whether the song has actually sounded at least once. Typing waits on this
   * rather than on a timer, so the letter never types itself out over silence —
   * see the effect below and the gate inside the typing effect.
   */
  const musicStartedRef = useRef(false);
  /** Set by the typing effect; poked whenever the music gate opens. */
  const tryStartTypingRef = useRef<(() => void) | null>(null);

  /* ----------------------------------------------------------- preferences */

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReduced(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  /**
   * The reader always wins. Any deliberate scroll hands control over and the
   * page stops following the cursor — nothing is more irritating than a page
   * that drags you back down while you are re-reading a line.
   */
  useEffect(() => {
    const release = () => {
      followRef.current = false;
    };
    window.addEventListener('wheel', release, { passive: true });
    window.addEventListener('touchmove', release, { passive: true });
    window.addEventListener('keydown', release);
    return () => {
      window.removeEventListener('wheel', release);
      window.removeEventListener('touchmove', release);
      window.removeEventListener('keydown', release);
    };
  }, []);

  /* --------------------------------------------------------------- typing */

  useEffect(() => {
    twRef.current?.stop();
    setCompleted(0);
    setSettled(false);
    settledRef.current = false;
    setMusicHint(false);

    if (reduced) {
      // No typing at all. The letter is simply present.
      setCompleted(paragraphs.length);
      setSettled(true);
      settledRef.current = true;
      return;
    }

    const texts = [...paragraphs];

    const tw = new Typewriter(
      texts,
      {
        onProgress: (p, visible) => {
          const node = liveRef.current;
          // React may not have re-rendered past the paragraph boundary yet, so
          // only write when the node on screen is the paragraph being typed.
          if (!node || Number(node.dataset.p) !== p) return;
          node.textContent = visible;
          // The untyped remainder stays in the layout, invisible. That is what
          // keeps the sheet the same height from the first frame to the last.
          if (restRef.current) restRef.current.textContent = texts[p].slice(visible.length);

          // Keep the cursor on screen. On a desktop the whole sheet already
          // fits, so this never fires; on a phone the letter is taller than the
          // screen and it follows the writing down.
          //
          // Throttled because getBoundingClientRect forces layout, and doing
          // that on every character would mean ~24 forced reflows a second for
          // a scroll that only needs to move a few times a paragraph.
          const now = performance.now();
          if (!followRef.current || now - lastFollow.current < 120) return;
          lastFollow.current = now;
          const limit = window.innerHeight * 0.72;
          const bottom = node.getBoundingClientRect().bottom;
          if (bottom > limit) window.scrollBy(0, bottom - limit);
        },
        onParagraphDone: (p) => setCompleted(p + 1),
        onChar: () => audioRef.current?.strike(),
        onDone: () => {
          settledRef.current = true;
          setSettled(true);
        },
      },
      { speed: letter.typingSpeed, breath: letter.breath },
    );

    twRef.current = tw;

    let cancelled = false;
    let pageReady = false;
    let started = false;
    let hintTimer = 0;

    // Typing is gated on the music having actually sounded, not just on the
    // page being ready — see `musicStartedRef`. Both this promise and the
    // `playing` effect below call in to open the gate; whichever comes last
    // is the one that actually starts the clock.
    const tryStart = () => {
      if (cancelled || started || !pageReady || !musicStartedRef.current) return;
      started = true;
      window.clearTimeout(hintTimer);
      setMusicHint(false);
      tw.start(run === 0 ? FIRST_KEY_MS : REPLAY_KEY_MS);
    };
    tryStartTypingRef.current = tryStart;

    void pageSettled().then(() => {
      if (cancelled) return;
      pageReady = true;
      tryStart();
      if (!started) {
        // Nobody has pressed play yet. Give it a moment — an autoplay attempt
        // may still land — before admitting the page is waiting on them.
        hintTimer = window.setTimeout(() => {
          if (!cancelled && !started) setMusicHint(true);
        }, MUSIC_HINT_MS);
      }
    });

    return () => {
      cancelled = true;
      window.clearTimeout(hintTimer);
      if (tryStartTypingRef.current === tryStart) tryStartTypingRef.current = null;
      tw.stop();
    };
  }, [run, reduced]);

  /**
   * Opens the music gate the moment the song actually sounds, whether that is
   * autoplay succeeding on its own or the person working the transport. This
   * runs independently of the typing-setup effect above so that toggling
   * playback later (pause/resume while reading) never resets the letter.
   */
  useEffect(() => {
    if (!playing) return;
    musicStartedRef.current = true;
    tryStartTypingRef.current?.();
  }, [playing]);

  /**
   * Empty the in-flight paragraph whenever the read position moves.
   *
   * The paragraph being typed is written straight to these nodes rather than
   * rendered by React — that is what keeps the letter to ~20 renders instead of
   * ~1,800. The cost is that React does not know there is text in there, so
   * when a paragraph completes and moves into its final position, the nodes
   * underneath still hold a copy of it. Clearing has to happen after React has
   * committed the finished paragraph and before the browser paints, which is
   * exactly a layout effect.
   */
  useBeforePaint(() => {
    if (liveRef.current) liveRef.current.textContent = '';
    if (restRef.current) {
      restRef.current.textContent = paragraphs[completed] ?? '';
    }
  }, [completed, run]);

  /* ---------------------------------------------------------------- audio */

  useEffect(() => {
    const a = new LetterAudio({
      src: letter.song.src,
      keySounds: letter.keySounds,
      keySrc: letter.keySoundSrc,
      keyVariations: letter.keySoundVariations,
      keyClick: letter.keyClick,
    });
    audioRef.current = a;
    return () => {
      a.dispose();
      audioRef.current = null;
    };
  }, []);

  /* Autoplay. An NFC tap opens this page cold, with nothing a browser will
     accept as a gesture, so the first attempt is very likely refused — we make
     it anyway, because some browsers do allow it and the song should be there
     from the first frame when they do.

     When we are refused, the next touch anywhere becomes the gesture instead.
     The person is already reading by then; they tap to skip the typing, or
     just to hold the phone, and the music arrives. Listeners are on capture so
     the player button's own stopPropagation cannot hide the gesture from us,
     and they retire the moment either playback starts or the person works the
     transport themselves — an autoplay that fights a deliberate pause would be
     worse than no autoplay at all. */
  useEffect(() => {
    const a = audioRef.current;
    if (!a) return;

    const ac = new AbortController();
    const opts = { capture: true, passive: true, signal: ac.signal } as const;

    // `start()` is async, so its answer can land after this effect has been
    // torn down and the instance disposed — StrictMode does exactly that on
    // every mount in development. Marking a disposed instance as playing would
    // show a pause button over silence.
    const live = () => audioRef.current === a && !ac.signal.aborted;

    const attempt = () => {
      if (tookOverRef.current) {
        ac.abort();
        return;
      }
      void a.start().then((sounding) => {
        if (!sounding || !live()) return;
        setPlaying(true);
        ac.abort();
      });
    };

    void a.start().then((sounding) => {
      if (!live()) return;
      if (sounding) {
        setPlaying(true);
        return;
      }
      if (tookOverRef.current) return;
      window.addEventListener('pointerdown', attempt, opts);
      window.addEventListener('touchstart', attempt, opts);
      window.addEventListener('keydown', attempt, opts);
    });

    return () => ac.abort();
  }, []);

  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      setProgress((prev) => audioRef.current?.progress((prev + 0.18) % 100) ?? prev);
    }, 300);
    return () => window.clearInterval(id);
  }, [playing]);

  const toggleSound = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    // From here on the transport is theirs: autoplay stops trying.
    tookOverRef.current = true;
    setPlaying((was) => {
      const next = !was;
      if (next) void audioRef.current?.start();
      else audioRef.current?.stop();
      return next;
    });
  }, []);

  /* -------------------------------------------------------------- controls */

  const skip = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    twRef.current?.finish();
  }, []);

  const replay = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    followRef.current = true;
    window.scrollTo({ top: 0 });
    setRun((n) => n + 1);
  }, []);

  const onStageClick = useCallback(() => {
    twRef.current?.finish();
  }, []);

  /* --------------------------------------------------------------- render */

  return (
    <main className={s.stage} onClick={onStageClick}>
      {background.photo && (
        <div
          className={s.backdrop}
          aria-hidden="true"
          style={{
            backgroundImage: `url("${background.photo}")`,
            backgroundPosition: background.position,
          }}
        />
      )}
      <Grain reduced={reduced} />
      <div className={s.vignette} aria-hidden="true" />

      <div style={SR_ONLY}>
        <h1>{pageTitle}</h1>
        {paragraphs.map((p, i) => (
          <p key={i}>{p}</p>
        ))}
      </div>

      <div className={s.column} aria-hidden="true">
        <div className={s.sheetWrap}>
          <div className={s.sheet}>
            {/* Inside the sheet, not behind it. These sat as siblings of the
                sheet at a lower z-index, which meant the opaque paper was
                painted straight over them and neither the fibre nor the folds
                were ever visible. */}
            <div className={s.paperGrain} aria-hidden="true" />
            <div className={`${s.crease} ${s.creaseTop}`} aria-hidden="true" />
            <div className={`${s.crease} ${s.creaseBottom}`} aria-hidden="true" />

            <div className={s.controls}>
              {settled ? (
                <button type="button" className={s.controlButton} onClick={replay}>
                  replay
                </button>
              ) : (
                <button type="button" className={s.controlButton} onClick={skip}>
                  skip
                </button>
              )}
            </div>

            <div className={s.body}>
              {paragraphs.map((p, i) => {
                if (i < completed) {
                  return (
                    <div key={i} className={s.para}>
                      {p}
                    </div>
                  );
                }

                if (i === completed) {
                  // The whole paragraph is in the layout: the part already
                  // typed, then the cursor, then the rest of it made invisible.
                  // Line breaks are therefore identical to the finished
                  // paragraph, and the sheet never changes height.
                  return (
                    <div key={i} className={s.para}>
                      <span ref={liveRef} data-p={i} />
                      {!settled && <span className={s.cursor} />}
                      <span ref={restRef} className={s.pending} />
                    </div>
                  );
                }

                return (
                  <div key={i} className={`${s.para} ${s.pending}`}>
                    {p}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {musicHint && (
        <div className={s.hint} aria-hidden="true">
          press play to begin
        </div>
      )}

      <div className={s.player}>
        <button
          type="button"
          className={s.playerButton}
          onClick={toggleSound}
          aria-label={playing ? 'Pause music' : 'Play music'}
        >
          {playing ? PAUSE_GLYPH : PLAY_GLYPH}
        </button>
        <div className={s.playerMeta}>
          <div className={s.playerTitle}>{letter.song.title}</div>
          <div className={s.playerArtist}>{letter.song.artist}</div>
        </div>
        <div className={s.playerMeter}>
          <Visualizer playing={playing} reduced={reduced} audio={audioRef} />
          <div className={s.playerTrack}>
            <div
              className={s.playerFill}
              style={{ width: `${(playing ? progress : 0).toFixed(1)}%` }}
            />
          </div>
        </div>
      </div>
    </main>
  );
}

/* -------------------------------------------------------------------------- */

/**
 * Film grain over the photograph.
 *
 * The photo used to be dithered at build time, which gave it a fixed screen.
 * This replaces that with grain that moves — which a baked file cannot do, and
 * which is the reason to spend a shader on it at all. A static PNG of noise
 * also costs about 2 MB, because noise is very close to incompressible; a
 * fragment shader generates it and stores nothing.
 *
 * Three things keep it cheap enough to run on the phone this is tapped from:
 *
 *  - Half resolution. Grain does not want device pixels, and the chunkier cell
 *    reads more like film anyway. This is most of the saving.
 *  - Capped at 30fps. Film is 24.
 *  - Stopped entirely while the tab is hidden.
 *
 * Without WebGL, or under reduced motion, the same canvas is painted once with
 * 2D noise and left alone — so the texture is still there, it simply does not
 * move.
 */
function Grain({ reduced }: { reduced: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;

    const still = () => {
      const ctx = cv.getContext('2d');
      if (!ctx) return;
      cv.width = Math.max(1, Math.round(window.innerWidth * 0.5));
      cv.height = Math.max(1, Math.round(window.innerHeight * 0.5));
      const img = ctx.createImageData(cv.width, cv.height);
      for (let i = 0; i < img.data.length; i += 4) {
        const v = Math.random() * 255;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
        img.data[i + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
    };

    if (reduced) {
      still();
      return;
    }

    const gl = cv.getContext('webgl', { antialias: false, depth: false, alpha: false });
    if (!gl) {
      still();
      return;
    }

    const compile = (type: number, src: string) => {
      const sh = gl.createShader(type)!;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      return sh;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}'));
    gl.attachShader(
      prog,
      compile(
        gl.FRAGMENT_SHADER,
        `precision highp float;
         uniform float t;

         /* Deliberately not the usual fract(sin(dot(p, ...))) hash.
            sin() loses precision at large arguments, and what comes out is not
            noise — it is faint diagonal streaks. Measured on this exact shader:
            the sin version correlates -0.36 with itself along one diagonal,
            which is the "lines" you can see in it. This one measures -0.011.
            (Hash without Sine, Dave Hoskins.) */
         float hash13(vec3 p3) {
           p3 = fract(p3 * 0.1031);
           p3 += dot(p3, p3.zyx + 31.32);
           return fract((p3.x + p3.y) * p3.z);
         }

         void main(){
           // Time enters as a third dimension rather than as an offset to the
           // coordinates. Offsetting slides one correlated field around, so the
           // structure moves with it; a third axis makes every frame an
           // independent field.
           float n = hash13(vec3(gl_FragCoord.xy, t));
           gl_FragColor = vec4(vec3(n), 1.0);
         }`,
      ),
    );
    gl.linkProgram(prog);
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    // One oversized triangle rather than two — fewer vertices, no seam.
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const uT = gl.getUniformLocation(prog, 't');

    const size = () => {
      cv.width = Math.max(1, Math.round(window.innerWidth * 0.5));
      cv.height = Math.max(1, Math.round(window.innerHeight * 0.5));
      gl.viewport(0, 0, cv.width, cv.height);
    };
    size();
    window.addEventListener('resize', size);

    let raf = 0;
    let last = 0;
    let tick = 0;
    const frame = (now: number) => {
      if (!document.hidden && now - last > 33) {
        last = now;
        // A bounded, well-spread seed rather than seconds-since-load. The hash
        // works in fract(), so an ever-growing input would slowly lose
        // precision over a long visit; stepping by the golden ratio and
        // wrapping keeps successive frames far apart and the value small.
        tick = (tick + 0.6180339887) % 1000;
        gl.uniform1f(uT, tick);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', size);
    };
  }, [reduced]);

  return <canvas ref={ref} className={s.grain} aria-hidden="true" />;
}

const VIZ_BARS = 13;

/**
 * A small equaliser driven by the analyser in LetterAudio.
 *
 * Bar heights are written straight to the DOM as transforms rather than held in
 * React state — 13 bars at 60fps would otherwise be ~800 renders a second — and
 * scaling instead of resizing keeps the whole thing on the compositor so it
 * never triggers layout. Same principle as the typing.
 */
function Visualizer({
  playing,
  reduced,
  audio,
}: {
  playing: boolean;
  reduced: boolean;
  audio: React.RefObject<LetterAudio | null>;
}) {
  const bars = useRef<(HTMLSpanElement | null)[]>([]);
  const raf = useRef(0);
  const read = useRef(new Float32Array(VIZ_BARS));
  const shown = useRef(new Float32Array(VIZ_BARS));

  useEffect(() => {
    const rest = () => {
      shown.current.fill(0);
      for (const el of bars.current) if (el) el.style.transform = 'scaleY(0.1)';
    };

    if (!playing || reduced) {
      rest();
      return;
    }

    const tick = () => {
      const live = audio.current?.levels(read.current) ?? false;
      for (let i = 0; i < VIZ_BARS; i++) {
        const target = live ? read.current[i] : 0;
        const current = shown.current[i];
        // Snap up with the transient, fall back slowly. Easing both directions
        // equally turns an equaliser into mush — the attack is the rhythm.
        shown.current[i] = target > current ? target : current + (target - current) * 0.16;
        const el = bars.current[i];
        if (el) el.style.transform = `scaleY(${(0.1 + shown.current[i] * 0.9).toFixed(3)})`;
      }
      raf.current = requestAnimationFrame(tick);
    };

    raf.current = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf.current);
      rest();
    };
  }, [playing, reduced, audio]);

  return (
    <div className={s.viz} aria-hidden="true">
      {Array.from({ length: VIZ_BARS }, (_, i) => (
        <span
          key={i}
          className={s.vizBar}
          ref={(el) => {
            bars.current[i] = el;
          }}
        />
      ))}
    </div>
  );
}
