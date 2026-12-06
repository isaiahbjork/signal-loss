// Turns the Flow photo set (photos-incoming/flow/sl-*.jpg, generated in Google Flow; the raw frames are not in the repo)
// into the storefront's responsive AVIF/WebP files. Same file names the pages and the theme already use:
//   {handle}-{model|back|detail}-{240|480|800|1200}   product images, 4:5 (the studio "front" is tools/cutouts.mjs)
//   lb-{1..6}-{800|1200|1376}                         lookbook stations, 16:9; lb-2-tall-{480|800|928} is the phone hero
//   hero-*, hero-2-*                                  older campaign frames, kept for the theme's fallbacks
// Every night frame goes through one film grade (see film()) so the set reads as a single shoot:
// blacks lifted, teal shadows against sodium highlights, a red halation around the street lights.
// Grain is a CSS overlay, not baked in, so the files stay small.
//   node tools/prints.mjs && node tools/photos.mjs && node tools/cutouts.mjs
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const IN = path.join(ROOT, 'photos-incoming/flow');
const OUT = path.join(ROOT, 'storefront/public/img');
// frames whose hoodie print was re-laid by tools/prints.mjs live in photos-incoming/fixed and win over the originals
const FIXED = path.join(ROOT, 'photos-incoming/fixed');
const src = (n) => (fs.existsSync(path.join(FIXED, `sl-${n}.jpg`)) ? path.join(FIXED, `sl-${n}.jpg`) : path.join(IN, `sl-${n}.jpg`));
// ONLY=lb-1,hero re-renders just the files made from those sources and leaves everything else in place
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;
const want = (n) => !ONLY || ONLY.includes(n);

// the fourth view is the real back where we shot one (a studio cutout, tools/cutouts.mjs), otherwise a 4:5 crop
// of a station frame: [source, centre x]
const PRODUCT = {
  'dead-air-hoodie': { model: 'model-hoodie', detail: 'detail-hoodie' },
  'test-pattern-tee': { back: ['hero', 0.335], model: 'model-tee', detail: 'detail-tee' },
  'off-air-work-jacket': { model: 'model-jacket', detail: 'detail-jacket' },
  'carrier-wave-cargo': { back: ['lb-4', 0.27], model: 'model-cargo', detail: 'detail-cargo' },
  '313-khz-beanie': { back: ['lb-6', 0.6], model: 'model-beanie', detail: 'detail-beanie' },
  'station-id-long-sleeve': { back: ['lb-3', 0.36], model: 'model-longsleeve', detail: 'detail-longsleeve' },
};
const NIGHT = (n) => /^(lb-|hero|model-|pm-)/.test(n);

// one film grade for every night frame
async function film(file) {
  const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  const n = w * h;
  const hi = Buffer.alloc(n);
  for (let i = 0, p = 0; i < n; i++, p += 3) {
    const L = (0.2126 * data[p] + 0.7152 * data[p + 1] + 0.0722 * data[p + 2]) / 255;
    hi[i] = L > 0.78 ? Math.min(255, (L - 0.78) * 1100) : 0;
  }
  const halo = await sharp(hi, { raw: { width: w, height: h, channels: 1 } }).blur(Math.max(6, w / 110)).raw().toBuffer();
  const o = Buffer.alloc(n * 3);
  const cl = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);
  for (let i = 0, p = 0; i < n; i++, p += 3) {
    let r = data[p], g = data[p + 1], b = data[p + 2];
    const L = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    const s = (1 - L) * (1 - L), k = L * L;
    r += -7 * s + 9 * k; g += 2 * s + 3 * k; b += 8 * s - 9 * k; // teal shadows, sodium highlights
    const a = halo[i] / 255;
    r += a * 70; g += a * 16; b += a * 6; // red halation around the lights
    o[p] = cl(r * 0.92 + 12); o[p + 1] = cl(g * 0.92 + 11); o[p + 2] = cl(b * 0.92 + 12); // blacks lifted to about #0b0b0c
  }
  return sharp(o, { raw: { width: w, height: h, channels: 3 } }).modulate({ saturation: 0.88 });
}
const load = async (n) => (NIGHT(n) ? sharp(await (await film(src(n))).png().toBuffer()) : sharp(src(n)));
const grade = (s) => s.modulate({ saturation: 0.94 }).linear(1.04, -4);

async function out(pipeline, name, widths, ratio) {
  for (const w of widths) {
    const h = Math.round(w / ratio);
    const base = grade(pipeline.clone().resize(w, h, { fit: 'cover', kernel: 'lanczos3' }));
    const q = /^(hero|lb-2-tall)/.test(name) ? 40 : w > 900 ? 44 : w < 300 ? 50 : 46;
    await base.clone().avif({ quality: q, effort: 6 }).toFile(path.join(OUT, `${name}-${w}.avif`));
    await base.clone().webp({ quality: w < 300 ? 72 : 74, effort: 6 }).toFile(path.join(OUT, `${name}-${w}.webp`));
  }
}
async function crop45(pipe, cx) {
  const buf = await pipe.png().toBuffer();
  const m = await sharp(buf).metadata();
  const w = Math.round(m.height * 0.8);
  const left = Math.max(0, Math.min(m.width - w, Math.round(m.width * cx - w / 2)));
  return sharp(buf).extract({ left, top: 0, width: w, height: m.height });
}

// clear the old photo renders (the cutouts are rebuilt right after by tools/cutouts.mjs)
if (!ONLY) for (const f of fs.readdirSync(OUT)) if (/\.(avif|webp)$/.test(f) && f !== 'static.webp') fs.rmSync(path.join(OUT, f));

for (const [h, views] of Object.entries(PRODUCT)) {
  for (const [v, s] of Object.entries(views)) {
    if (!want(Array.isArray(s) ? s[0] : s)) continue;
    const p = Array.isArray(s) ? await crop45(await load(s[0]), s[1]) : await load(s);
    await out(p, `${h}-${v}`, [240, 480, 800, 1200], 0.8);
  }
  process.stdout.write('.');
}
for (let i = 1; i <= 6; i++) if (want(`lb-${i}`)) await out(await load(`lb-${i}`), `lb-${i}`, [800, 1200, 1376], 16 / 9);
// phone hero: the Ambassador Bridge frame cut to 4:5 around the back print
if (want('lb-2')) await out(await crop45(await load('lb-2'), 0.62), 'lb-2-tall', [480, 800, 928], 0.8);
for (const n of ['hero', 'hero-2']) if (want(n)) await out(await load(n), n, [800, 1200, 1376], 16 / 9);
// the hero gets its own frame (the parking-deck back print, in no other slot) and a phone cut around the print;
// the contact sheet and The 313 get outtakes plus daylight and detail frames, so the set isn't all night flash
if (want('hero-r4')) {
  await out(await load('hero-r4'), 'hero-r4', [800, 1200, 1376, 1920], 16 / 9);
  await out(await crop45(await load('hero-r4'), 0.66), 'hero-r4-tall', [480, 800, 928], 0.8);
}
for (const n of ['hero-r4-b', 'pm-close', 'day-market', 'day-press', 'day-tag', 'day-studio']) if (want(n) && fs.existsSync(src(n))) await out(await load(n), n, [800, 1200, 1376], 16 / 9);
console.log('\ndone', fs.readdirSync(OUT).length, 'files');
