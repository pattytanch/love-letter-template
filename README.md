# A letter that types itself

A one-page website for one letter. Your words type themselves out on paper
while a song plays.

You change the words, song and background in one file,
[`letter.config.ts`](letter.config.ts), all on github.com, without code.

## Make it yours

**1. Copy it.** Click **Use this template → Create a new repository** and pick
**Private**, so strangers can't read your letter on GitHub.

**2. Write.** Open `letter.config.ts`, click the pencil, and replace the example
paragraphs. Put each paragraph in backticks with a comma after it:

```ts
letter: [
  `Dear Sam,`,
  `Your first paragraph.`,
  `Love,
Alex`,
],
```

About 1,500 characters fits on one page. Don't use backticks inside your text.
Click **Commit changes** to save.

**3. Add a song.** Open `public/audio/`, click **Add file → Upload files**, and
add an MP3 under 5 MB. Then fill in `song` in `letter.config.ts`:

```ts
song: {
  title: 'our song',
  artist: 'the band',
  file: 'our-song.mp3',
},
```

Leave `file` empty and a soft tune plays instead.

**4. Add a background.** Upload a JPG to `public/background/` and fill in
`background`:

```ts
background: {
  photo: 'us.jpg',
  position: 'center',
  color: '#345161',
},
```

`position` picks which part of the photo shows, like `'center top'`. `color`
fills the space around the paper, or the whole background if `photo` is empty.
Darker photos work best. To change the photo later, upload it with a new name.

**5. Put it online.** Sign in to [vercel.com](https://vercel.com) with GitHub,
click **Add New → Project**, pick your copy and click **Deploy**. It's free, and
every change you save goes live in about a minute.

Send the link, print it as a QR code, or put it on an NFC sticker.

## Extras

- Change the typing speed and pauses under `typing` in `letter.config.ts`.
- [`keychains/`](keychains/) has 3D-printable photo keychains and a guide for
  cutting the photos. Add an NFC sticker and the keychain opens the letter.

## Privacy

- Anyone with the link can open the letter. Search engines are asked not to
  list it.
- Phone photos can record where they were taken. The website removes this, but
  the file on GitHub keeps it. On iPhone, turn it off before uploading: Share →
  Options → Location.
- The site has no tracking.

## Good to know

- Browsers block sound until you tap, so the first tap starts the music and the
  typing.
- The iPhone silent switch mutes the music.
- Skip and replay are at the top right of the paper.
- Accents, other alphabets and emoji work, in a plainer font.

How it's built: [`docs/how-it-works.md`](docs/how-it-works.md). Fonts: TT2020
and Courier Prime ([free licence](public/fonts/LICENSE.md)).
