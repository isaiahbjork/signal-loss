// Studio product shots from the flat lays: each garment lifted off the concrete (Apple Vision subject lift,
// run once into photos-incoming/cut/ with a local `liftsubject` command-line tool), then set on one even ground with
// a soft contact shadow, same scale rules for every piece. Writes {handle}-front-{240|480|800|1200}, the two real
// backs and arc-0N-{...} (4:5) next to the other storefront images. Run after tools/photos.mjs.
//   node tools/cutouts.mjs            (GROUND=#hex / DARK=#hex to change the grounds)
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const IN = path.join(ROOT, 'photos-incoming/cut');
const OUT = path.join(ROOT, 'storefront/public/img');
const GROUND = process.env.GROUND || '#D9D6CF';
// output name -> cutout source. Drop 07 on the bone ground, past drops (the archive) on the dark one.
const SETS = {
  'dead-air-hoodie-front': 'flat-hoodie', 'test-pattern-tee-front': 'flat-tee', 'off-air-work-jacket-front': 'flat-jacket', 'carrier-wave-cargo-front': 'flat-cargo',
  '313-khz-beanie-front': 'flat-beanie', 'station-id-long-sleeve-front': 'flat-longsleeve', 'static-crew-socks-front': 'flat-socks', 'dead-air-tote-front': 'flat-tote', 'station-sticker-pack-front': 'flat-stickers',
  'dead-air-hoodie-back': 'back-hoodie', 'off-air-work-jacket-back': 'back-jacket',
  'arc-01': 'arc-01', 'arc-02': 'arc-02', 'arc-03': 'arc-03', 'arc-04': 'arc-04', 'arc-05': 'arc-05', 'arc-06': 'arc-06',
};
const DARK = process.env.DARK || '#262624';
// how much of the frame a piece fills: long pieces by height, small ones smaller so the set reads at one scale
const FILL = { 'flat-beanie': 0.5, 'flat-socks': 0.62, 'flat-stickers': 0.62, 'arc-06': 0.5, 'flat-tote': 0.7, 'flat-cargo': 0.84, 'back-hoodie': 0.72, 'back-jacket': 0.76 };
const W = 1200, H = 1500;

async function piece(name) {
  // threshold the soft matte so no faint concrete survives at the edges
  const img = sharp(path.join(IN, `sl-${name}.png`)).ensureAlpha();
  const { data, info } = await img.raw().toBuffer({ resolveWithObject: true });
  for (let i = 3; i < data.length; i += 4) data[i] = data[i] < 24 ? 0 : data[i] > 232 ? 255 : data[i];
  return sharp(data, { raw: info }).trim({ threshold: 1 }).png().toBuffer();
}

for (const [out, name] of Object.entries(SETS)) {
  const buf = await piece(name);
  const m = await sharp(buf).metadata();
  const f = FILL[name] ?? 0.8;
  const s = Math.min((W * f) / m.width, (H * f * 0.92) / m.height);
  const w = Math.round(m.width * s), h = Math.round(m.height * s);
  const fg = await sharp(buf).resize(w, h, { kernel: 'lanczos3' }).png().toBuffer();
  // contact shadow: the garment's own alpha, padded so the blur can spread past its edges, as explicit RGBA
  const { data: rgba } = await sharp(fg).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const PAD = 60, pw = w + PAD * 2, ph = h + PAD * 2;
  const pad = Buffer.alloc(pw * ph);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) pad[(y + PAD) * pw + x + PAD] = rgba[(y * w + x) * 4 + 3];
  const blurred = await sharp(pad, { raw: { width: pw, height: ph, channels: 1 } }).blur(20).extractChannel(0).raw().toBuffer();
  const dark = out.startsWith('arc-');
  const sh = Buffer.alloc(pw * ph * 4);
  for (let i = 0; i < pw * ph; i++) { sh[i * 4] = dark ? 0 : 26; sh[i * 4 + 1] = dark ? 0 : 24; sh[i * 4 + 2] = dark ? 0 : 20; sh[i * 4 + 3] = Math.round(blurred[i] * (dark ? 0.5 : 0.34)); }
  const shadow = await sharp(sh, { raw: { width: pw, height: ph, channels: 4 } }).png().toBuffer();
  const left = Math.round((W - w) / 2), top = Math.round((H - h) / 2 + H * 0.01);
  const base = sharp({ create: { width: W, height: H, channels: 3, background: dark ? DARK : GROUND } })
    .composite([{ input: shadow, left: left - PAD + 4, top: top - PAD + 16 }, { input: fg, left, top }]);
  const full = await base.png().toBuffer();
  const file = out;
  for (const ww of [240, 480, 800, 1200]) {
    const r = sharp(full).resize(ww, Math.round(ww * 1.25), { kernel: 'lanczos3' }).modulate({ saturation: 0.94 });
    await r.clone().avif({ quality: ww > 900 ? 50 : 54, effort: 6 }).toFile(path.join(OUT, `${file}-${ww}.avif`));
    await r.clone().webp({ quality: 80, effort: 6 }).toFile(path.join(OUT, `${file}-${ww}.webp`));
  }
  process.stdout.write('.');
}
console.log('\ncutouts on', GROUND);
