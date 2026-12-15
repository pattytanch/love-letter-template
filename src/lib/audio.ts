/**
 * Sound.
 *
 * Ported from the prototype, which synthesises everything in the Web Audio API
 * so the letter has a voice before any real track exists: a four-oscillator pad
 * under a lowpass, each voice drifting on its own slow LFO, plus a filtered
 * noise burst per keystroke for the typewriter.
 *
 * Supply `src` and the pad steps aside for the real track. The key strikes stay
 * either way.
 *
 * One thing the prototype left as mock and this does not: the progress bar reads
 * the actual playback position rather than sweeping on a timer.
 *
 * The song tries to start on its own. Browsers will not play audio without a
 * user gesture, so that attempt usually fails on a cold open — `start()` says
 * so honestly, and the caller falls back to the first touch on the page as the
 * gesture. Nothing is remembered between visits: every arrival begins the same
 * way.
 */

export class LetterAudio {
  private ctx: AudioContext | null = null;
  private bus: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private mediaSrc: MediaElementAudioSourceNode | null = null;
  // Concrete buffer type: getByteFrequencyData will not take an
  // ArrayBufferLike-backed view.
  private freq: Uint8Array<ArrayBuffer> | null = null;
  private pad: OscillatorNode[] | null = null;
  private el: HTMLAudioElement | null = null;
  private src?: string;
  private keySounds: boolean;
  private keySrc?: string;
  private keyBuf: AudioBuffer | null = null;
  private keyLoading = false;

  private keyVariations: number;
  private keyClick: number;

  constructor(opts: {
    /** Music track. Empty falls back to the synthesised pad. */
    src?: string;
    /** Whether keypresses make any sound at all. */
    keySounds?: boolean;
    /** Keypress sample pack. Empty falls back to a synthesised click. */
    keySrc?: string;
    /** How many recordings the pack holds, laid end to end. */
    keyVariations?: number;
    /** Decibels of high-shelf lift on each keypress. See `strike`. */
    keyClick?: number;
  }) {
    this.src = opts.src || undefined;
    this.keySounds = opts.keySounds ?? true;
    this.keySrc = opts.keySrc || undefined;
    this.keyVariations = Math.max(1, opts.keyVariations ?? 1);
    this.keyClick = opts.keyClick ?? 0;
  }

  private ensure(): AudioContext | null {
    if (this.ctx) return this.ctx;
    const AC =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    this.ctx = new AC();

    // Everything musical runs through the analyser on its way out, so the
    // visualiser reads the track (or the pad) and nothing else. Key strikes
    // deliberately bypass it — typewriter clicks are not part of the music.
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 256;
    this.analyser.smoothingTimeConstant = 0.75;
    this.analyser.connect(this.ctx.destination);

    this.bus = this.ctx.createGain();
    this.bus.gain.value = 0.0001;
    this.bus.connect(this.analyser);
    return this.ctx;
  }

  /**
   * Begins playback, and reports whether sound is actually coming out.
   *
   * The distinction matters for autoplay. `el.play()` resolving is not proof
   * of audio: once the element is routed into the analyser, its output goes
   * through the AudioContext instead of straight to the speakers, and a
   * context the browser has refused to resume swallows it. The element is
   * then playing, silently, burning through the song. So a suspended context
   * counts as a refusal — the track is rewound and the caller is told no.
   */
  async start(): Promise<boolean> {
    if (this.src) {
      // The context is created for the real track too, not just the pad. It
      // feeds the analyser, and it is also what the key strikes need — before
      // this, setting a real track silently killed the typewriter sound,
      // because nothing ever built a context for it to play into.
      const ctx = this.ensure();

      if (!this.el) {
        this.el = new Audio(this.src);
        this.el.loop = true;
        this.el.volume = 0.55;
        this.el.preload = 'none';
        this.el.setAttribute('playsinline', '');

        if (ctx && this.analyser) {
          try {
            // Same-origin only, and once per element — hence the guard above.
            this.mediaSrc = ctx.createMediaElementSource(this.el);
            this.mediaSrc.connect(this.analyser);
          } catch {
            // No analysis available. The element still plays on its own.
          }
        }
      }

      try {
        if (ctx) await ctx.resume();
      } catch {
        /* Refused without a gesture. Checked below rather than thrown on. */
      }

      try {
        await this.el.play();
      } catch {
        return false;
      }

      if (this.mediaSrc && this.ctx?.state !== 'running') {
        // Playing into a stopped graph. Rewind so that when a gesture does
        // arrive the song starts at the top rather than part-way in.
        this.el.pause();
        this.el.currentTime = 0;
        return false;
      }

      return true;
    }

    const ctx = this.ensure();
    if (!ctx || !this.bus) return false;
    try {
      await ctx.resume();
    } catch {
      return false;
    }

    if (!this.pad) {
      this.pad = [];
      const filt = ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.value = 620;
      filt.connect(this.bus);

      [110, 164.81, 220, 277.18].forEach((f, i) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'sine';
        // Detune alternating voices so the pad beats gently instead of sitting still.
        o.frequency.value = f * (1 + (i % 2 ? 0.0016 : -0.0016));
        g.gain.value = 0.16 / (i + 1);

        const lfo = ctx.createOscillator();
        const lg = ctx.createGain();
        lfo.type = 'sine';
        lfo.frequency.value = 0.05 + i * 0.017;
        lg.gain.value = 0.06 / (i + 1);
        lfo.connect(lg);
        lg.connect(g.gain);
        lfo.start();

        o.connect(g);
        g.connect(filt);
        o.start();
        this.pad!.push(o, lfo);
      });
    }

    this.bus.gain.cancelScheduledValues(ctx.currentTime);
    this.bus.gain.linearRampToValueAtTime(0.09, ctx.currentTime + 2.2);
    return ctx.state === 'running';
  }

  stop() {
    this.el?.pause();
    if (this.ctx && this.bus) {
      this.bus.gain.cancelScheduledValues(this.ctx.currentTime);
      this.bus.gain.linearRampToValueAtTime(0.0001, this.ctx.currentTime + 0.6);
    }
  }

  /**
   * One keypress.
   *
   * Short and plain on purpose. An earlier version layered a noise body with a
   * long sine "thock" — which sounds good played once and awful played at
   * typing speed: the 110ms tail against a keypress every ~42ms meant three of
   * them overlapping at all times, and the individual sounds smeared into a
   * continuous low drone. Nothing was clipping; it was just too long.
   *
   * So: one voice, ~40ms, gone before the next key lands. A soft attack keeps
   * it from ticking, a lowpass keeps it from clacking, and a small amount of
   * low end gives it body without ringing on.
   *
   * Point `keySoundSrc` at a real recording and this is bypassed entirely.
   */
  strike() {
    if (!this.keySounds) return;
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;

    const t = ctx.currentTime;
    // Straight to the output, around the analyser — keystrokes are not music
    // and would make the visualiser stutter on every letter.
    const out = ctx.destination;

    // A real recording, if one has been supplied and has finished decoding.
    if (this.keySrc) {
      this.loadKeySample(ctx);
      if (this.keyBuf) {
        // The file holds several recordings of the same key end to end, so the
        // slot length falls out of the file itself — nothing to keep in sync.
        const slot = this.keyBuf.duration / this.keyVariations;
        const pick = Math.floor(Math.random() * this.keyVariations);

        const s = ctx.createBufferSource();
        s.buffer = this.keyBuf;
        // A touch of pitch and level on top of the variations, so even a repeat
        // of the same slot is not identical.
        s.playbackRate.value = 0.97 + Math.random() * 0.06;

        const g = ctx.createGain();
        // Levelled by rendering the pack at typing rate and matching the RMS of
        // the click this replaced, so swapping to real samples did not quietly
        // make the typing twice as loud as the music.
        //
        // The shelf below adds energy, so it gets its own make-up: half the
        // shelf's dB, since it lifts part of the spectrum rather than all of
        // it. Without this, turning up `keyClick` would mostly just turn up the
        // volume, and every adjustment would need re-levelling by hand.
        const makeup = Math.pow(10, -this.keyClick / 40);
        g.gain.value = (0.052 + Math.random() * 0.021) * makeup;

        if (this.keyClick > 0) {
          // Clicky and thocky are the two ends of the same axis: where the
          // energy sits. Lifting the shelf above ~3kHz brings out the tick of
          // the stem, and rolling off below ~200Hz takes away the hollow of the
          // case — together they move a press from thock towards click without
          // touching the recording.
          const hp = ctx.createBiquadFilter();
          hp.type = 'highpass';
          hp.frequency.value = 200;
          const shelf = ctx.createBiquadFilter();
          shelf.type = 'highshelf';
          shelf.frequency.value = 3000;
          shelf.gain.value = this.keyClick;

          s.connect(hp);
          hp.connect(shelf);
          shelf.connect(g);
        } else {
          s.connect(g);
        }

        g.connect(out);
        s.start(t, pick * slot, slot);
        return;
      }
    }

    const dur = 0.042;
    const n = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, n, ctx.sampleRate);
    const ch = buf.getChannelData(0);
    const attack = ctx.sampleRate * 0.0018;
    for (let i = 0; i < n; i++) {
      const ramp = Math.min(1, i / attack);
      ch[i] = (Math.random() * 2 - 1) * ramp * Math.pow(1 - i / n, 4.5);
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 780 + Math.random() * 260;
    bp.Q.value = 0.6;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2600 + Math.random() * 600;
    const gain = ctx.createGain();
    // Levelled against the prototype's original click, measured at typing rate:
    // same loudness (RMS), lower peak. The turn-this knob if it wants to be
    // louder or quieter.
    gain.gain.value = 0.105 + Math.random() * 0.032;

    src.connect(bp);
    bp.connect(lp);
    lp.connect(gain);
    gain.connect(out);
    src.start(t);
    src.stop(t + dur);
  }

  /** Fetched and decoded once, on the first keypress that needs it. */
  private loadKeySample(ctx: AudioContext) {
    if (!this.keySrc || this.keyBuf || this.keyLoading) return;
    this.keyLoading = true;
    fetch(this.keySrc)
      .then((r) => r.arrayBuffer())
      .then((b) => ctx.decodeAudioData(b))
      .then((buf) => {
        this.keyBuf = buf;
      })
      .catch(() => {
        // Missing or undecodable — the synthesised click carries on.
        this.keySrc = undefined;
      })
      .finally(() => {
        this.keyLoading = false;
      });
  }

  /**
   * Fills `out` with band levels from 0 to 1, low frequencies first.
   * Returns false when there is nothing to read, so the caller can rest the
   * bars rather than draw noise.
   *
   * Bands are spaced logarithmically rather than evenly. An FFT's bins are
   * linear in frequency, so an even split puts almost every bar in the treble,
   * where music has little energy — the visualiser would barely twitch. Log
   * spacing matches how the ear divides pitch, which is what makes the bars
   * look like they are following the song.
   */
  levels(out: Float32Array): boolean {
    const a = this.analyser;
    if (!a || !this.ctx || this.ctx.state !== 'running') return false;

    if (!this.freq || this.freq.length !== a.frequencyBinCount) {
      this.freq = new Uint8Array(a.frequencyBinCount);
    }
    a.getByteFrequencyData(this.freq);

    const n = out.length;
    const lo = 1;
    const hi = Math.min(this.freq.length - 1, 56); // ~10kHz; above that is air
    for (let i = 0; i < n; i++) {
      const from = Math.floor(lo * Math.pow(hi / lo, i / n));
      const to = Math.max(from + 1, Math.floor(lo * Math.pow(hi / lo, (i + 1) / n)));
      let sum = 0;
      for (let b = from; b < to; b++) sum += this.freq[b];
      out[i] = sum / (to - from) / 255;
    }
    return true;
  }

  /** 0–100. Real position for a real track; a slow sweep for the synth pad. */
  progress(fallback: number): number {
    if (this.el && this.el.duration > 0) {
      return (this.el.currentTime / this.el.duration) * 100;
    }
    return fallback;
  }

  dispose() {
    this.stop();
    this.pad?.forEach((n) => {
      try {
        n.stop();
      } catch {
        /* already stopped */
      }
    });
    this.pad = null;
    this.keyBuf = null;
    this.mediaSrc = null;
    this.analyser = null;
    this.el = null;
    void this.ctx?.close().catch(() => {});
    this.ctx = null;
  }
}
