// ─────────────────────────────────────────────────────────────────────────────
//  YOUR LETTER — this is the only file you need to edit.
//
//  Everything between the `backticks` is yours to change. Leave the backticks,
//  commas and brackets where they are. See README.md for the full how-to.
// ─────────────────────────────────────────────────────────────────────────────

const config = {
  /** Shown in the browser tab. */
  pageTitle: 'A letter',

  /**
   * The letter, one paragraph per pair of backticks.
   *
   * Aim for about 1,500 characters in total: enough to say something, and it
   * still fits on one sheet without scrolling on a laptop. Longer works too;
   * the paper just grows and the page scrolls.
   *
   * A line break inside a paragraph (like the sign-off below) is kept as-is.
   */
  letter: [
    `Dear you,`,

    `This is where your letter goes. Open letter.config.ts and replace these paragraphs with your own words, each one inside its own pair of backticks.`,

    `When someone opens the page, it types itself out at the pace a person would write it, with little pauses after commas and full stops, as if someone were thinking between phrases.`,

    `Keep it to about fifteen hundred characters. Long enough to say something real, short enough to read in one sitting.`,

    `With love,
Me`,
  ],

  /**
   * The song that plays while the letter types.
   *
   * Put an .mp3 in the `public/audio/` folder and write its file name below,
   * e.g. file: 'our-song.mp3'. Leave file empty ('') and a soft synthesised
   * chord plays instead, so there is always something to hear.
   */
  song: {
    title: 'a song for you',
    artist: 'your artist',
    file: '',
  },

  /**
   * What sits behind the paper.
   *
   * photo:    put a .jpg in `public/background/` and write its file name here,
   *           e.g. photo: 'us.jpg'. Leave empty ('') for just the colour.
   * position: which part of the photo shows when the screen crops it.
   *           'center' for the middle, 'center top' for the top,
   *           'center 70%' for further down, and so on.
   * color:    the colour around the paper (and under the photo while it loads).
   *           Any hex colour, e.g. '#345161' dusk blue, '#5b3a4a' plum,
   *           '#2f4a3a' forest.
   */
  background: {
    photo: '',
    position: 'center',
    color: '#345161',
  },

  /**
   * Optional. How the typing feels.
   *
   * speed:  how fast the keys go. 0.4 is slow, 2.5 is very fast.
   * pauses: how long it stops to think after commas and full stops.
   *         1 is brisk, 2 is very deliberate.
   */
  typing: {
    speed: 0.88,
    pauses: 1.6,
  },
};

export default config;
