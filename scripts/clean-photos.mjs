// Runs after `next build`, on the copies of your photos in out/background/.
//
// Photos from a phone usually carry hidden metadata: the GPS location where
// they were taken, the time, the phone model. Anyone who downloads the image
// can read it. This re-saves each published photo without any of that, turned
// the right way up, and no bigger than 2000px, which is plenty for a background
// and much faster to load.
//
// Your original files in public/background/ are left exactly as they are.

import { readdir, rename, stat } from 'node:fs/promises';
import path from 'node:path';

const DIR = path.join(process.cwd(), 'out', 'background');
const MAX = 2000;

let sharp;
try {
  sharp = (await import('sharp')).default;
} catch {
  console.warn('clean-photos: sharp is not installed, so photo metadata was NOT removed.');
  process.exit(0);
}

let files = [];
try {
  files = await readdir(DIR);
} catch {
  process.exit(0); // no background folder in this build
}

for (const name of files) {
  const ext = path.extname(name).toLowerCase();
  const file = path.join(DIR, name);
  const tmp = `${file}.tmp`;

  let img = sharp(file, { failOn: 'none' })
    // Turn the image the right way up using its own orientation tag, before
    // that tag is thrown away with the rest of the metadata.
    .rotate()
    .resize({ width: MAX, height: MAX, fit: 'inside', withoutEnlargement: true });

  if (ext === '.jpg' || ext === '.jpeg') img = img.jpeg({ quality: 82, mozjpeg: true });
  else if (ext === '.png') img = img.png({ compressionLevel: 9 });
  else if (ext === '.webp') img = img.webp({ quality: 82 });
  else if (ext === '.avif') img = img.avif({ quality: 60 });
  else continue; // not a photo (e.g. the folder's README)

  try {
    const before = (await stat(file)).size;
    // sharp writes no metadata unless asked to, so the new file has no GPS,
    // EXIF, XMP or IPTC data.
    await img.toFile(tmp);
    await rename(tmp, file);
    const after = (await stat(file)).size;
    console.log(
      `clean-photos: ${name} metadata removed (${Math.round(before / 1024)} KB -> ${Math.round(after / 1024)} KB)`,
    );
  } catch (err) {
    console.warn(`clean-photos: could not process ${name}: ${err.message}`);
  }
}
