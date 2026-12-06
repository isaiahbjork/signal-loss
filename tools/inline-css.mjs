// Post-build: inline the one stylesheet into every page so the first paint (and the hero photo) doesn't wait on a second request.
import fs from 'node:fs';
import path from 'node:path';
const DIST = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../dist');
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.html') ? [path.join(d, e.name)] : []));
let n = 0;
for (const f of walk(DIST)) {
  let h = fs.readFileSync(f, 'utf8');
  h = h.replace(/<link rel="stylesheet" crossorigin href="([^"]+\.css)">/g, (m, href) => {
    const css = fs.readFileSync(path.join(DIST, href.replace(/^\/signal-loss\//, '')), 'utf8');
    n++;
    return `<style>${css}</style>`;
  });
  fs.writeFileSync(f, h);
}
console.log('inlined css into', n, 'pages');
