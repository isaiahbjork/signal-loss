// Copies shared CSS/fonts/images into theme/assets, builds the theme JS, zips the theme, writes products.csv.
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const A = path.join(ROOT, 'theme/assets');
fs.mkdirSync(A, { recursive: true });
// CSS: drop the storefront @font-face rules (theme.liquid declares them with asset_url)
let css = fs.readFileSync(path.join(ROOT, 'storefront/src/css/main.css'), 'utf8');
css = css.replaceAll("url('/img/static.webp')", "url('static.webp')");
css = css.replace(/@font-face \{ font-family: '(Big Shoulders Display|Space Mono|Inter)';[^}]*\}\n/g, '');
fs.writeFileSync(path.join(A, 'signal-loss.css'), '/* Generated from storefront/src/css/main.css by tools/build-theme.mjs */\n' + css);
for (const f of ['bsd-900.woff2', 'mono-400.woff2', 'inter-var.woff2']) fs.copyFileSync(path.join(ROOT, 'fonts', f), path.join(A, f));
for (const f of fs.readdirSync(A)) if (/^(lb-\d|hero|teaser-poster)/.test(f)) fs.rmSync(path.join(A, f));
for (let i = 1; i <= 6; i++) fs.copyFileSync(path.join(ROOT, `storefront/public/img/lb-${i}-1200.webp`), path.join(A, `lb-${i}-1200.webp`));
for (const f of ['hero-1200.webp', 'hero-2-1200.webp', 'hero-r4-1200.webp', 'hero-r4-tall-800.webp', 'lb-2-tall-800.webp', 'static.webp']) fs.copyFileSync(path.join(ROOT, 'storefront/public/img', f), path.join(A, f));
fs.copyFileSync(path.join(ROOT, 'storefront/public/img/dead-air-hoodie-detail-800.webp'), path.join(A, 'manifesto-tag-800.webp')); // the manifesto's Fig. 2 fallback
execSync('BASE=/ npx vite build --config vite.theme.config.js', { cwd: ROOT, stdio: 'inherit' });
fs.rmSync(path.join(ROOT, 'theme.zip'), { force: true });
execSync('zip -qr ../theme.zip . -x ".*"', { cwd: path.join(ROOT, 'theme') });
console.log('theme.zip', fs.statSync(path.join(ROOT, 'theme.zip')).size);
