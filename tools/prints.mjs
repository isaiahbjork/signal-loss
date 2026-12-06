// Re-lays the hoodie's front print on the worn frames. At 30-40 px wide the generated print breaks up
// ("DEAD|IR", "DEAD A R"), so the print from the studio flat lay (the one in the product shot) is lifted as an
// ink layer (print / bare fabric), the broken one is painted out with the fabric around it, and the lifted layer
// is multiplied back on, mapped to the chest by three corners. Drawstrings that hang over the print are kept.
// Reads photos-incoming/flow/sl-*.jpg, writes photos-incoming/fixed/sl-*.jpg (tools/photos.mjs prefers those).
//   node tools/prints.mjs && ONLY=lb-1,lb-6,model-hoodie,hero node tools/photos.mjs
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const IN = path.join(ROOT, 'photos-incoming/flow');
const OUT = path.join(ROOT, 'photos-incoming/fixed');
fs.mkdirSync(OUT, { recursive: true });

// the print on the flat lay: [left, top, width, height] in sl-flat-hoodie.jpg
const SRC = { file: 'sl-flat-hoodie.jpg', box: [414, 483, 101, 107] };
// per frame: where the print's top-left, top-right and bottom-left corners sit, and the drawstrings to keep
// (each [x0, y0, x1, y1, half-width])
const JOBS = {
  'lb-1': { tl: [675.6, 233.4], tr: [711.8, 228.8], bl: [676.2, 277.4], keep: [[686.4, 198, 672.6, 247.6, 1.5], [703.5, 194, 703.5, 248.4, 1.3]] },
  'model-hoodie': { tl: [429.2, 383.2], tr: [481.4, 370.8], bl: [432.6, 435.6], keep: [[424.2, 376, 423.6, 440, 1.5], [460.9, 366, 463.2, 436, 1.3]] },
  'lb-6': { tl: [673.8, 256.2], tr: [715.4, 258.2], bl: [676.4, 304.8], keep: [] },
  hero: { tl: [362.6, 223.8], tr: [404, 228.8], bl: [364.2, 271.8], keep: [] },
};

const raw = async (file, region) => {
  let s = sharp(file).removeAlpha();
  if (region) s = s.extract(region);
  const { data, info } = await s.raw().toBuffer({ resolveWithObject: true });
  return { d: Float32Array.from(data), w: info.width, h: info.height };
};

// ink layer: print / fabric per channel, 1 = bare fabric
const [sl, st, sw, sh] = SRC.box;
const flat = await raw(path.join(IN, SRC.file), { left: sl - 6, top: st - 6, width: sw + 12, height: sh + 12 });
const fab = [0, 1, 2].map((c) => {
  const v = [];
  for (let y = 0; y < flat.h; y++) for (let x = 0; x < flat.w; x++) if (x < 5 || y < 5 || x >= flat.w - 5 || y >= flat.h - 5) v.push(flat.d[(y * flat.w + x) * 3 + c]);
  return v.sort((a, b) => a - b)[v.length >> 1];
});
const ink = new Float32Array(sw * sh * 3);
for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
  const p = ((y + 6) * flat.w + x + 6) * 3;
  let m = [0, 1, 2].map((c) => Math.min(1, flat.d[p + c] / fab[c]));
  const lo = Math.min(...m);
  if (lo > 0.955) m = [1, 1, 1]; // fabric texture stays out of the layer
  else if (lo > 0.9) { const k = (0.955 - lo) / 0.055; m = m.map((v) => 1 - (1 - v) * k); }
  for (let c = 0; c < 3; c++) ink[(y * sw + x) * 3 + c] = 0.1 + 0.9 * m[c]; // a little flare: printed black is never 0 in a photo
}
const inkAt = (u, v, c) => {
  if (u < 0 || v < 0 || u > sw - 1 || v > sh - 1) return 1;
  const x0 = Math.floor(u), y0 = Math.floor(v), fx = u - x0, fy = v - y0;
  const x1 = Math.min(sw - 1, x0 + 1), y1 = Math.min(sh - 1, y0 + 1);
  const g = (x, y) => ink[(y * sw + x) * 3 + c];
  return (g(x0, y0) * (1 - fx) + g(x1, y0) * fx) * (1 - fy) + (g(x0, y1) * (1 - fx) + g(x1, y1) * fx) * fy;
};
const distSeg = (px, py, [x0, y0, x1, y1]) => {
  const dx = x1 - x0, dy = y1 - y0;
  const t = Math.max(0, Math.min(1, ((px - x0) * dx + (py - y0) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - x0 - t * dx, py - y0 - t * dy);
};

for (const [name, job] of Object.entries(JOBS)) {
  const file = path.join(IN, `sl-${name}.jpg`);
  const meta = await sharp(file).metadata();
  const [ax, ay] = job.tl, ux = job.tr[0] - ax, uy = job.tr[1] - ay, vx = job.bl[0] - ax, vy = job.bl[1] - ay;
  const det = ux * vy - uy * vx;
  // target pixel -> print coordinates (0..1, 0..1)
  const toUV = (x, y) => { const dx = x - ax, dy = y - ay; return [(dx * vy - dy * vx) / det, (ux * dy - uy * dx) / det]; };
  const xs = [ax, ax + ux, ax + vx, ax + ux + vx], ys = [ay, ay + uy, ay + vy, ay + uy + vy];
  const PAD = 14;
  const L = Math.floor(Math.min(...xs)) - PAD, T = Math.floor(Math.min(...ys)) - PAD;
  const W = Math.ceil(Math.max(...xs)) + PAD - L, H = Math.ceil(Math.max(...ys)) + PAD - T;
  const img = await raw(file, { left: L, top: T, width: W, height: H });
  const lenU = Math.hypot(ux, uy), lenV = Math.hypot(vx, vy);
  const GROW = 4.5; // the old print's halo
  // hole: the old print, repainted. skip: string shadows, never a source for the fill. cord / shade: the drawstring
  // where it hangs over the print (the line given is its shadow edge; the cord lies to the left of it).
  const hole = new Uint8Array(W * H), unknown = new Uint8Array(W * H), cord = new Uint8Array(W * H), shade = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const px = x + L + 0.5, py = y + T + 0.5, i = y * W + x;
    const [u, v] = toUV(px, py);
    const inside = u > -GROW / lenU && u < 1 + GROW / lenU && v > -GROW / lenV && v < 1 + GROW / lenV;
    if (inside) hole[i] = unknown[i] = 1;
    for (const k of job.keep) {
      const d = distSeg(px, py, k);
      if (d < k[4] + 3) unknown[i] = 1;
      if (!inside) continue;
      const side = (px - k[0]) * (k[3] - k[1]) - (py - k[1]) * (k[2] - k[0]) > 0 ? 1 : -1; // +1 = right of a downward line
      const sd = d * side;
      if (sd > -0.55 && sd <= 0.75) shade[i] = 1; else if (sd <= -0.55 && sd > -2.5) cord[i] = 1;
    }
  }
  // paint the old print out: diffuse the fabric in from the edge of the hole
  const fill = Float32Array.from(img.d);
  const mean = [0, 0, 0]; let n = 0;
  for (let i = 0; i < W * H; i++) if (!unknown[i]) { n++; for (let c = 0; c < 3; c++) mean[c] += img.d[i * 3 + c]; }
  for (let i = 0; i < W * H; i++) if (unknown[i]) for (let c = 0; c < 3; c++) fill[i * 3 + c] = mean[c] / n;
  for (let it = 0; it < 900; it++) for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x;
    if (!unknown[i]) continue;
    for (let c = 0; c < 3; c++) fill[i * 3 + c] = (fill[(i - 1) * 3 + c] + fill[(i + 1) * 3 + c] + fill[(i - W) * 3 + c] + fill[(i + W) * 3 + c]) / 4;
  }
  // lay the lifted print on: 5x5 samples per pixel, so the 3x reduction is an area average
  const out = Float32Array.from(img.d);
  const SS = 5;
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (!hole[i]) continue;
    const m = [0, 0, 0];
    for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
      const [u, v] = toUV(x + L + (sx + 0.5) / SS, y + T + (sy + 0.5) / SS);
      for (let c = 0; c < 3; c++) m[c] += inkAt(u * (sw - 1), v * (sh - 1), c);
    }
    const g = rnd() * 2.4; // a trace of the file's own noise, so the patch isn't the one clean spot
    // the cord hangs in front of the print (bare fabric colour); its shadow falls on the print
    for (let c = 0; c < 3; c++) out[i * 3 + c] = Math.max(0, Math.min(255, fill[i * 3 + c] * (cord[i] ? 0.98 : (m[c] / (SS * SS)) * (shade[i] ? 0.6 : 1)) + g));
  }
  // soften the join by the photo's own softness (about 0.6 px)
  const soft = await sharp(Buffer.from(Uint8Array.from(out)), { raw: { width: W, height: H, channels: 3 } }).blur(0.55).raw().toBuffer();
  const patch = Buffer.alloc(W * H * 3);
  for (let i = 0; i < W * H; i++) for (let c = 0; c < 3; c++) patch[i * 3 + c] = hole[i] ? soft[i * 3 + c] : Math.round(img.d[i * 3 + c]);
  const png = await sharp(patch, { raw: { width: W, height: H, channels: 3 } }).png().toBuffer();
  await sharp(file).composite([{ input: png, left: L, top: T }]).jpeg({ quality: 96, chromaSubsampling: '4:4:4' }).toFile(path.join(OUT, `sl-${name}.jpg`));
  console.log(name, `${meta.width}x${meta.height}`, 'print at', L + PAD, T + PAD, `${Math.round(lenU)}x${Math.round(lenV)} px`);
}
