/**
 * The typing engine.
 *
 * The pacing curve is ported unchanged from the Claude Design prototype — base
 * rate with jitter, occasional rushes, and held breaths after punctuation. That
 * curve is the thing that makes this read as a person rather than a machine, so
 * it is the one part deliberately not "improved".
 *
 * What did change is how it runs. The prototype called setState once per
 * character over a chained setTimeout, which meant ~1,800 React renders per
 * letter and a timeline that quietly desynchronises whenever the tab is
 * backgrounded (browsers clamp background timers to roughly 1/second, so you
 * come back to a letter still crawling through paragraph two).
 *
 * This runs on requestAnimationFrame against a wall clock. React is told only
 * when a whole paragraph lands; the paragraph mid-flight is written straight to
 * a DOM node. ~20 renders instead of ~1,800.
 */

export type TypewriterEvents = {
  /** The paragraph currently being typed, and how much of it is visible. */
  onProgress: (paraIndex: number, visible: string) => void;
  /** A paragraph finished. Fired before onProgress for the next one. */
  onParagraphDone: (paraIndex: number) => void;
  /** A character was committed — used for the key-strike sound. */
  onChar?: (ch: string) => void;
  onDone: () => void;
};

export type TypewriterOptions = {
  /** Author-facing speed dial, as in the prototype. Higher is faster. */
  speed?: number;
  /**
   * Extra multiplier on top of `speed`, for a faster second pass when the
   * reader already knows what the letter says. Unused by default.
   */
  rate?: number;
  /**
   * Scales the pauses — after a comma, a full stop, a paragraph — without
   * touching the keystrokes between them.
   *
   * This is the emotional dial, and it is separate from `speed` on purpose.
   * Slowing the keystrokes makes the writer seem hesitant at the keys, which
   * reads as laboured. Lengthening the pauses makes them seem to be thinking
   * between phrases, which reads as feeling. 1 is the prototype's pacing.
   */
  breath?: number;
  /**
   * Paragraph to begin at. Used when the language is switched mid-read so the
   * letter carries on from where it was instead of starting over.
   */
  startAt?: number;
};

export class Typewriter {
  private paras: string[];
  private events: TypewriterEvents;
  private speed: number;
  private rate: number;
  private breath: number;

  private p = 0; // paragraph index
  private i = 0; // character index within that paragraph
  private nextAt = 0;
  private raf = 0;
  private running = false;
  private finished = false;

  constructor(paras: string[], events: TypewriterEvents, opts: TypewriterOptions = {}) {
    this.paras = paras;
    this.events = events;
    this.speed = opts.speed ?? 1;
    this.rate = opts.rate ?? 1;
    this.breath = opts.breath ?? 1;
    this.p = opts.startAt ?? 0;
  }

  /**
   * Delay in ms before the character *after* `prev` is committed.
   *
   * Two parts, kept separate so `breath` can stretch one without the other:
   * `key` is how fast the keys go, `pause` is how long the writer stops.
   */
  private delayFor(prev: string | undefined, prevPrev: string | undefined): number {
    let key = 28 + Math.random() * 24;

    if (this.rush > 0) {
      this.rush--;
      key = 18 + Math.random() * 10;
    } else if (Math.random() < 0.02) {
      // Every so often the writer gets a clear run at a phrase.
      this.rush = 8 + Math.floor(Math.random() * 16);
    }

    let pause = 0;
    if (prev === ' ') pause += 8 + Math.random() * 26;
    if (prev && /[,;:ๆ]/.test(prev)) pause += 110 + Math.random() * 90;
    if (prev && /[.!?]/.test(prev)) pause += 260 + Math.random() * 180;
    if (prev === '—' || prev === '-') pause += 120 + Math.random() * 110;
    if (prev === '\n') pause += prevPrev === '\n' ? 480 : 320;
    if (Math.random() < 0.012) pause += 150 + Math.random() * 260; // a hesitation

    return (key + pause * this.breath) / (this.speed * this.rate);
  }
  private rush = 0;

  /** Pause between paragraphs — the prototype's double-newline beat. */
  private paragraphPause(): number {
    return (28 + Math.random() * 24 + 480 * this.breath) / (this.speed * this.rate);
  }

  start(delayMs = 0) {
    if (this.running || this.finished) return;
    this.running = true;
    this.nextAt = performance.now() + delayMs;
    this.raf = requestAnimationFrame(this.frame);
  }

  /**
   * The most of the timeline that may be replayed in a single frame.
   *
   * Two things have to be true at once. Returning from a backgrounded tab must
   * not machine-gun through every character it owes — rAF does not run while
   * hidden, so `now` can jump by minutes. But a slow or throttled surface (an
   * occluded window, a phone in low-power mode) must still type at a sensible
   * rate. An earlier version resynced the clock to `now` whenever it was more
   * than 500ms behind, which quietly capped the whole engine at one character
   * per frame the moment frames came slower than that.
   *
   * Capping the catch-up instead of discarding it keeps both: ~7 characters of
   * budget per frame, so 60fps is untouched and 3fps still reads as typing.
   */
  private static readonly MAX_CATCHUP_MS = 220;

  private frame = (now: number) => {
    if (!this.running) return;

    if (now - this.nextAt > Typewriter.MAX_CATCHUP_MS) {
      this.nextAt = now - Typewriter.MAX_CATCHUP_MS;
    }

    let advanced = false;
    // Bounds the work in one frame even if a delay is pathologically small.
    let budget = 64;

    while (now >= this.nextAt && this.running && budget-- > 0) {
      const para = this.paras[this.p] ?? '';

      if (this.i >= para.length) {
        this.events.onParagraphDone(this.p);
        this.p++;
        this.i = 0;
        if (this.p >= this.paras.length) {
          this.stop();
          this.finished = true;
          this.events.onDone();
          return;
        }
        this.nextAt += this.paragraphPause();
        advanced = false;
        continue;
      }

      const ch = para[this.i];
      this.i++;
      advanced = true;
      this.events.onChar?.(ch);
      this.nextAt += this.delayFor(ch, para[this.i - 2]);
    }

    if (advanced) this.events.onProgress(this.p, this.paras[this.p].slice(0, this.i));
    this.raf = requestAnimationFrame(this.frame);
  };

  /** Jump to the end. Used by tap-to-skip and by the reduced-motion path. */
  finish() {
    if (this.finished) return;
    this.stop();
    for (let p = this.p; p < this.paras.length; p++) this.events.onParagraphDone(p);
    this.finished = true;
    this.events.onDone();
  }

  stop() {
    this.running = false;
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  get isFinished() {
    return this.finished;
  }
}
