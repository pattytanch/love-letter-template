# A letter that types itself

A one-page website for one letter. When someone opens it, your words type
themselves out on a sheet of paper at the pace a person would write them, while
a song plays.

To make it yours, you edit the words, the song and the background in one file,
[`letter.config.ts`](letter.config.ts), and upload your song and photo to two
folders. You can do all of it on github.com without writing any code.

---

## Make it yours

### 1. Get your own copy

Click **Use this template → Create a new repository** at the top of this page.

Choose **Private**. Your letter is stored in the repository, so anyone who can
see the repository can read it. (The site itself still works fine from a
private repository.)

### 2. Write your letter

Open [`letter.config.ts`](letter.config.ts) in your copy and click the pencil
icon to edit. Replace the example paragraphs with your own:

```ts
letter: [
  `Dear Sam,`,

  `Your first paragraph.`,

  `Your second paragraph.`,

  `Love,
Alex`,
],
```

- Each paragraph goes inside its own pair of backticks `` ` `` with a comma after it.
- Apostrophes and quotes are fine, but don't use backticks inside your text.
- Press Enter inside a paragraph for a line break (good for sign-offs).
- About 1,500 characters fits on one sheet on a laptop. A longer letter makes
  the paper taller and the page scrolls.

Click **Commit changes** to save.

### 3. Add your song

1. Open the [`public/audio/`](public/audio/) folder → **Add file → Upload files**
   → drop in your `.mp3`.
2. In `letter.config.ts`, fill in the song:

```ts
song: {
  title: 'our song',
  artist: 'the band',
  file: 'our-song.mp3',   // exactly the file name you uploaded
},
```

Keep it under about 5 MB, since people often open this on a phone. Leave
`file: ''` empty and a soft synthesized chord plays instead.

### 4. Change the background

1. Upload a photo to [`public/background/`](public/background/) the same way.
2. In `letter.config.ts`:

```ts
background: {
  photo: 'us.jpg',          // the file name you uploaded, or '' for no photo
  position: 'center',       // which part shows: 'center top', 'center 70%', ...
  color: '#345161',         // the colour around the paper
},
```

Use a JPG about 1,500 px wide and under 500 KB. Darker or slightly hazy photos
work best because the paper stands out against them. If you swap the photo
later, give the new file a new name, or some browsers will keep showing the old
one.

Without a photo, the background is a soft gradient of `color`.

### 5. Put it online (free)

1. Go to [vercel.com](https://vercel.com) and sign in with GitHub.
2. **Add New → Project** → pick your repository → **Deploy**. Don't change any
   settings.
3. You get a link like `your-letter.vercel.app`. Send it, print it as a QR code,
   or write it to an NFC tag (any NFC writer app, as a **URL** record).

From then on, every change you commit on GitHub goes live in about a minute.

<sub>Netlify and Cloudflare Pages work too: build command `npm run build`,
output folder `out`.</sub>

---

## Optional

**Typing feel.** In `letter.config.ts`, `typing.speed` is how fast the keys go
(0.4 slow to 2.5 fast) and `typing.pauses` is how long it stops to think after
commas and full stops (1 brisk, 2 very deliberate).

**Tab title.** `pageTitle` in `letter.config.ts`.

**A keychain to tap.** [`keychains/`](keychains/) has 3D-printable photo
keychains (a mini CRT TV, a jelly phone and a strawberry egg) and a template for
cutting the photos that go in them. Add an NFC sticker with your letter's link
and the keychain opens the letter.

**Preview on your computer.** With [Node.js](https://nodejs.org) 20 or newer:

```bash
npm install
```

```bash
npm run dev
```

Then open http://localhost:3000. Changes show up as you save.

---

## Privacy

- Anyone who has the link can open the letter. It isn't password-protected, but
  the site asks search engines not to list the page, the photo or the song.
- Keep your copy of the repository private (step 1). In a public repository,
  anyone can read the letter and download your song and photo from GitHub.
- Photos from a phone usually record where they were taken. The build removes
  that from the photo on your website, but the file in your repository keeps
  it. To remove it before uploading on an iPhone, tap Share → Options and turn
  off Location.
- The site loads nothing from other websites and sends no tracking or
  analytics.

## Good to know

- The letter waits for the music. Browsers don't allow sound until the visitor
  taps something, so the first tap starts the song and the typing. If nobody
  taps, a small "press play to begin" appears.
- On iPhone, the silent switch mutes the music, and a website can't override it.
- Skip and replay are at the top right of the paper.
- The typewriter font covers English letters and punctuation. Accented letters,
  other alphabets and emoji still show up, in a plainer fallback font.
- People who've set their device to reduce motion see the whole letter at once,
  without the typing.

[`docs/how-it-works.md`](docs/how-it-works.md) explains how the paper, pacing,
sound and grain are made.

Fonts: TT2020 and Courier Prime, both under the SIL Open Font License
([details](public/fonts/LICENSE.md)).
