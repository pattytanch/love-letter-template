// Reads letter.config.ts (at the top of the project) and turns it into what the
// page needs. You should not need to edit this file — change the config instead.

import config from '../../letter.config';

/**
 * Accepts a bare file name ('our song.mp3') but forgives a pasted path
 * ('public/audio/our song.mp3', '/audio/our song.mp3') by keeping only the last
 * part. Spaces and other characters are escaped so the URL still works.
 */
function served(folder: string, file: string): string {
  const name = file.trim().split('/').pop() ?? '';
  return name ? `/${folder}/${encodeURIComponent(name)}` : '';
}

export const pageTitle = config.pageTitle;

export const paragraphs: readonly string[] = config.letter;

export const background = {
  photo: served('background', config.background.photo),
  position: config.background.position || 'center',
  color: config.background.color || '#345161',
};

export const letter = {
  song: {
    title: config.song.title,
    artist: config.song.artist,
    /**
     * Empty falls back to a slow four-voice pad synthesised in the Web Audio
     * API. The file is only fetched once play is pressed (preload="none"), so
     * it never competes with the letter itself.
     */
    src: served('audio', config.song.file),
  },
  /** Higher is faster (0.4–2.5). */
  typingSpeed: config.typing.speed,
  /**
   * How long the letter stops to think. Scales the pauses after commas, full
   * stops and paragraph breaks, and leaves the keystrokes alone.
   */
  breath: config.typing.pauses,

  /* ---- Keypress sound (advanced; see docs/how-it-works.md) ---------------- */

  /** The click on each keypress. */
  keySounds: true,
  /**
   * Real recordings of a keypress, several laid end to end in one file at equal
   * spacing. A random one plays per keystroke. Empty this and the click is
   * synthesised instead. Make your own with scripts/key-sample.py.
   */
  keySoundSrc: '/audio/keys.wav',
  keySoundVariations: 5,
  /**
   * How clicky the keypress is, in decibels of high-shelf lift above ~3kHz.
   * 0 is the recording untouched; past about 12 it starts to sound thin.
   */
  keyClick: 8,
} as const;
