// Mini static-site generator: writes every storefront page into storefront/ from data/catalog.json.
// The markup mirrors the Liquid sections in theme/ one-to-one (same classes, same data-attributes).
import fs from 'node:fs';
import path from 'node:path';
import { REVIEWS } from './reviews.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const SF = path.join(ROOT, 'storefront');
const cat = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/catalog.json'), 'utf8'));
const hotspots = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/hotspots.json'), 'utf8'));
const B = process.env.BASE ?? '/signal-loss/';
const SITE = 'https://isaiahbjork.github.io/signal-loss/';
const { drop, products, archive, stations } = cat;
const P = Object.fromEntries(products.map((p) => [p.handle, p]));
const A = Object.fromEntries((cat.addons || []).map((a) => [a.handle, a]));
const priceOf = (h) => (P[h] ? +P[h].priceRange.minVariantPrice.amount : A[h].price);
const money = (p) => `$${Math.round(+p.priceRange.minVariantPrice.amount)}`;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const oneSize = (p) => p.sizes.length === 1;
const ARROW = '<span class="arr" aria-hidden="true">→</span>';

// ---------- one icon left: the close cross (everything else is type) ----------
const sprite = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs><symbol id="i-close" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="square"><path d="M6 6l12 12M18 6 6 18"/></symbol></defs></svg>`;
const icon = (n, cls = '') => `<svg class="icon ${cls}" aria-hidden="true" focusable="false"><use href="#i-${n}"/></svg>`;

// ---------- SVG components ----------
const SMPTE = ['#C0C0C0', '#C0C000', '#00C0C0', '#00C000', '#C000C0', '#C00000', '#0000C0'];
const smpteBar = (cls = '') => `<svg class="smpte ${cls}" viewBox="0 0 700 40" preserveAspectRatio="none" aria-hidden="true">${SMPTE.map((c, i) => `<rect x="${i * 100}" width="101" height="27" fill="${c}"/>`).join('')}${['#0000C0', '#131313', '#C000C0', '#131313', '#00C0C0', '#131313', '#C0C0C0'].map((c, i) => `<rect x="${i * 100}" y="27" width="101" height="3" fill="${c}"/>`).join('')}<rect y="30" width="125" height="10" fill="#00214C"/><rect x="125" y="30" width="125" height="10" fill="#fff"/><rect x="250" y="30" width="125" height="10" fill="#32006A"/><rect x="375" y="30" width="325" height="10" fill="#131313"/></svg>`;

// the mark: a test-card roundel losing its signal, one red block where the colour bars drop out
const ROUNDEL = `<g transform="translate(20 20)"><clipPath id="rc"><circle r="15.5"/></clipPath><g clip-path="url(#rc)">${SMPTE.map((c, k) => `<rect x="${(-15.5 + k * 31 / 7).toFixed(2)}" y="-16" width="${(31 / 7 + .2).toFixed(2)}" height="16.5" fill="${c}"/>`).join('')}${SMPTE.map((c, k) => `<rect x="${(-9.5 + k * 31 / 7).toFixed(2)}" y=".5" width="${(31 / 7 + .2).toFixed(2)}" height="4.5" fill="${c}"/>`).join('')}<rect x="-15.5" y=".5" width="6" height="4.5" fill="#FF2A1F"/><rect x="-16" y="5" width="32" height="11" fill="#0A0A09"/>${[0, 2, 4].map((k) => `<rect x="${-15.5 + k * 6.2}" y="5" width="6.2" height="11" fill="#EDEAE3"/>`).join('')}</g><circle r="18.6" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M-18.6 0H-15.5M15.5 0H18.6M0 -18.6V-15.5M0 15.5V18.6" stroke="currentColor" stroke-width="2"/></g>`;
// header size: a clean wordmark (the cut version is for big uses only, see the footer)
const logo = `<svg class="logo__svg" viewBox="0 0 296 40" aria-hidden="true">${ROUNDEL}<text x="52" y="35.5" font-family="Big Shoulders Display, Impact, sans-serif" font-weight="900" font-size="43" letter-spacing="1.2" fill="currentColor">SIGNAL LOSS</text></svg>`;

// one mark: the theme's logo snippet and the favicon come from the same mark
fs.writeFileSync(path.join(ROOT, 'theme/snippets/logo.liquid'), logo + '\n');
fs.writeFileSync(path.join(SF, 'public/favicon.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" rx="6" fill="#0A0A09"/><g color="#EDEAE3">${ROUNDEL.replace('id="rc"', 'id="fc"').replace('url(#rc)', 'url(#fc)')}</g></svg>`);
const tag = (n, total = 300) => `<svg class="numtag" viewBox="0 0 120 56" aria-hidden="true"><path d="M14 2h104v52H14L2 28Z" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="18" cy="28" r="4" fill="none" stroke="currentColor" stroke-width="2"/><text x="72" y="36" text-anchor="middle" font-family="Space Mono, monospace" font-size="20" fill="currentColor">${n}/${total}</text></svg>`;

// Detroit as a radio map: river, the Woodward hub-and-spoke avenues, wave rings from the studio, and (on The 313)
// the six lookbook stations, each a link that tunes the dial to it.
// station point, then where its frequency sits [x, y, anchor]; the plates under the map are the legend
const STATION_XY = { 'lb-1': [160, 350, 160, 334, 'middle'], 'lb-2': [42, 402, 42, 386, 'middle'], 'lb-3': [322, 300, 310, 296, 'end'], 'lb-4': [262, 372, 250, 376, 'end'], 'lb-5': [380, 360, 380, 386, 'middle'], 'lb-6': [532, 395, 532, 379, 'middle'] };
const detroitMap = ({ plotted = false } = {}) => {
  const cx = 300, cy = 392;
  const spokes = [['WOODWARD', -97, 300, 0], ['GRATIOT', -50, 270, 0], ['GRAND RIVER', -140, 280, 0], ['MICHIGAN AVE', -172, 220, -10], ['JEFFERSON', -9, 150, -12]];
  const rings = [56, 112, 168, 224, 280, 336];
  const pt = (a, d) => [cx + Math.cos((a * Math.PI) / 180) * d, cy + Math.sin((a * Math.PI) / 180) * d];
  const st = plotted ? stations.map((s) => { const [x, y, lx, ly, an] = STATION_XY[s.img]; return `<a href="${B}lookbook.html#f${s.freq.toFixed(1)}" class="radio-map__st"><title>${s.freq.toFixed(1)} FM, ${esc(s.place)}: tune the lookbook here</title><circle cx="${x}" cy="${y}" r="14" fill="transparent"/><rect x="${x - 4.5}" y="${y - 4.5}" width="9" height="9" transform="rotate(45 ${x} ${y})" fill="#FF2A1F"/><text x="${lx}" y="${ly}" text-anchor="${an}" class="radio-map__label radio-map__label--st">${s.freq.toFixed(1)}</text></a>`; }).join('') : '';
  return `<svg class="radio-map" viewBox="0 0 600 460" role="img" aria-labelledby="mapt${plotted ? 'p' : ''} mapd${plotted ? 'p' : ''}"><title id="mapt${plotted ? 'p' : ''}">Detroit drawn as a radio map</title><desc id="mapd${plotted ? 'p' : ''}">The avenues fan out from Campus Martius like the 1807 Woodward plan, the Detroit River runs along the bottom, and broadcast rings spread from our studio near Eastern Market.${plotted ? ' The six lookbook stations are marked; each one opens the lookbook tuned to it.' : ''}</desc>
  <defs><clipPath id="mapclip${plotted ? 'p' : ''}"><rect width="600" height="404"/></clipPath></defs>
  <g fill="none" stroke="currentColor" clip-path="url(#mapclip${plotted ? 'p' : ''})">
    ${rings.map((r, i) => `<circle class="radio-map__ring" style="--i:${i}" cx="${cx + 40}" cy="${cy - 64}" r="${r}" stroke-width="1" stroke-dasharray="${i % 2 ? '2 6' : 'none'}" opacity="${(0.6 - i * 0.08).toFixed(2)}"/>`).join('')}
    ${spokes.map(([, a]) => { const [x, y] = pt(a, 460); return `<path d="M${cx} ${cy} L${x.toFixed(0)} ${y.toFixed(0)}" stroke-width="1.25" stroke="#7a7873"/>`; }).join('')}
  </g>
  <path d="M0 420 C120 404 220 428 300 410 C380 394 470 424 600 384 V460 H0 Z" fill="#161615"/>
  <path d="M0 420 C120 404 220 428 300 410 C380 394 470 424 600 384" fill="none" stroke="currentColor" stroke-width="1.5"/>
  <path d="M488 404 C512 394 540 392 566 386" stroke="currentColor" stroke-width="6" stroke-linecap="round" opacity=".7"/>
  ${spokes.map(([n, a, d, dy]) => { const [x, y] = pt(a, d); return `<text x="${x.toFixed(0)}" y="${(y + dy).toFixed(0)}" class="radio-map__label" text-anchor="middle">${n}</text>`; }).join('')}
  <text x="24" y="446" class="radio-map__label">DETROIT RIVER</text><text x="590" y="446" class="radio-map__label" text-anchor="end">WINDSOR, ON</text>
  <circle cx="${cx + 40}" cy="${cy - 64}" r="5" fill="none" stroke="#FF2A1F" stroke-width="2"/><text x="${cx + 52}" y="${cy - (plotted ? 52 : 82)}" class="radio-map__label radio-map__label--red">WSL 313 · STUDIO</text>
  <circle cx="${cx}" cy="${cy}" r="3.5" fill="currentColor"/><text x="${cx - 12}" y="${cy + 20}" class="radio-map__label" text-anchor="end">CAMPUS MARTIUS</text>
  ${st}
  </svg>`;
};

// size-guide garment diagram
const measureSvg = (p) => {
  const k = p.measure.kind;
  const arrow = (x1, y1, x2, y2, label, lx, ly, id) => `<g class="m-arrow" data-col="${id}"><path d="M${x1} ${y1} L${x2} ${y2}" stroke="#FF2A1F" stroke-width="2.5" marker-start="url(#ah)" marker-end="url(#ah)"/><text x="${lx}" y="${ly}" class="m-label">${label}</text></g>`;
  const defs = `<defs><marker id="ah" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 1 L9 5 L0 9 Z" fill="#FF2A1F"/></marker></defs>`;
  if (k === 'top') {
    const long = !['T-Shirt'].includes(p.productType);
    const body = long ? 'M120 40 L80 52 L42 120 C30 190 24 250 22 300 L56 302 C62 250 70 190 86 132 L88 330 L232 330 L234 132 C250 190 258 250 264 302 L298 300 C296 250 290 190 278 120 L240 52 L200 40 C190 62 175 72 160 72 C145 72 130 62 120 40 Z'
      : 'M120 40 L80 52 L22 100 L50 150 L88 128 L88 330 L232 330 L232 128 L270 150 L298 100 L240 52 L200 40 C190 62 175 72 160 72 C145 72 130 62 120 40 Z';
    return `<svg class="measure" viewBox="0 0 320 360" role="img" aria-label="${esc(p.title)} measured flat: chest pit to pit, body length from the high shoulder, sleeve from the shoulder seam">${defs}<path d="${body}" fill="none" stroke="currentColor" stroke-width="2"/>
    ${arrow(92, 150, 228, 150, 'A', 156, 142, 0)}${arrow(250, 50, 250, 328, 'B', 258, 196, 1)}${long ? arrow(84, 60, 40, 296, 'C', 40, 180, 2) : arrow(82, 58, 34, 108, 'C', 40, 74, 2)}</svg>`;
  }
  if (k === 'bottom') return `<svg class="measure" viewBox="0 0 320 360" role="img" aria-label="Pants measured flat: waist, inseam, leg opening">${defs}<path d="M90 20 L230 20 L236 120 L262 340 L176 344 L160 130 L144 344 L58 340 L84 120 Z" fill="none" stroke="currentColor" stroke-width="2"/>${arrow(92, 36, 228, 36, 'A', 154, 58, 0)}${arrow(168, 140, 172, 336, 'B', 182, 240, 1)}${arrow(62, 352, 140, 352, 'C', 96, 346, 2)}</svg>`;
  return `<svg class="measure" viewBox="0 0 320 360" role="img" aria-label="Beanie measured flat: height uncuffed, width, cuff">${defs}<path d="M90 300 L90 120 C90 40 230 40 230 120 L230 300 Z" fill="none" stroke="currentColor" stroke-width="2"/><path d="M90 240 H230" stroke="currentColor" stroke-width="1.5" stroke-dasharray="4 4"/>${arrow(254, 60, 254, 300, 'A', 262, 186, 0)}${arrow(92, 320, 228, 320, 'B', 154, 344, 1)}${arrow(70, 242, 70, 298, 'C', 48, 276, 2)}</svg>`;
};

// ---------- image helpers ----------
const pic = (name, alt, { sizes = '(min-width: 900px) 33vw, 50vw', widths = [480, 800, 1200], w = 1200, h = 1500, lazy = true, cls = '', fetch = '', defer = false, vt = '' } = {}) => {
  const ss = (ext) => widths.map((x) => `${B}img/${name}-${x}.${ext} ${x}w`).join(', ');
  const plain = `<picture class="${cls}"${vt ? ` style="view-transition-name:${vt}"` : ''}><source type="image/avif" srcset="${ss('avif')}" sizes="${sizes}"><img src="${B}img/${name}-${widths[1]}.webp" srcset="${ss('webp')}" sizes="${sizes}" width="${w}" height="${h}" alt="${esc(alt)}"${lazy ? ' loading="lazy" decoding="async"' : ''}${fetch ? ` fetchpriority="${fetch}"` : ''} draggable="false"></picture>`;
  if (!defer) return plain;
  // below-the-fold grids: the request waits until the picture is ~one screen away (main.js), so it never competes with the hero
  return `<picture class="${cls}" data-defer><source type="image/avif" data-srcset="${ss('avif')}" sizes="${sizes}"><img data-src="${B}img/${name}-${widths[1]}.webp" data-srcset="${ss('webp')}" sizes="${sizes}" width="${w}" height="${h}" alt="${esc(alt)}" decoding="async" draggable="false"></picture><noscript>${plain}</noscript>`;
};

// ---------- crawl (the marquee that runs across) ----------
// items are text, or { html } for a live number
const crawl = (items, cls = '', attrs = '') => { const run = items.map((t) => `<span>${typeof t === 'object' ? t.html : esc(t)}</span><i aria-hidden="true">●</i>`).join(''); return `<div class="crawl ${cls}" aria-hidden="true" ${attrs}><div class="crawl__track"><div class="crawl__run">${run}</div><div class="crawl__run">${run}</div></div></div>`; };
const rgbFilter = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><filter id="rgb" x="-5%" y="0" width="110%" height="100%" color-interpolation-filters="sRGB"><feColorMatrix in="SourceGraphic" type="matrix" values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="r"/><feOffset in="r" dx="-7" result="r2"/><feColorMatrix in="SourceGraphic" type="matrix" values="0 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 1 0" result="gb"/><feOffset in="gb" dx="5" result="gb2"/><feBlend in="r2" in2="gb2" mode="screen"/></filter></svg>`;
const LEFT = '<b data-drop-left>300</b>';

// ---------- layout ----------
const NAV = [['Drop 07', 'index.html'], ['Shop', 'shop.html'], ['Lookbook', 'lookbook.html'], ['Archive', 'archive.html'], ['The 313', 'about.html']];
function layout({ file, title, desc, body, bodyClass = '', preload = '' }) {
  const canonical = SITE + file.replace('index.html', '');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${canonical}">
<meta name="theme-color" content="#0A0A0A">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:type" content="website"><meta property="og:url" content="${canonical}"><meta property="og:image" content="${SITE}img/hero-r4-1200.webp">
<link rel="icon" href="${B}favicon.svg" type="image/svg+xml">
<link rel="preload" href="${B}fonts/bsd-900.woff2" as="font" type="font/woff2" crossorigin>
${preload}
<link rel="stylesheet" href="/src/css/main.css">
<script>document.documentElement.classList.add('js');if(/[?&](preview|state|t)=?/.test(location.search))document.documentElement.classList.add('show-switch');</script>
</head>
<body class="${bodyClass}" data-drop-start="${drop.startsAt}">
${sprite}${rgbFilter}
<a class="skip" href="#main">Skip to content</a>
<div class="announce" role="region" aria-label="Drop info"><p class="sr-only" data-announce>Drop 07 “Dead Air” opens ${drop.startsAtLabel}. 300 numbered units, limit 2 per customer, ships from Detroit.</p>${crawl(['Drop 07 “Dead Air”', drop.startsAtLabel, '300 units, numbered 001–300', 'Limit 2 per customer', 'No restocks', 'Ships from Detroit, MI', 'WSL 313 signs off 03:12'], 'announce__crawl', 'data-when="pre"')}${crawl(['On air now', 'Drop 07 “Dead Air”', { html: `${LEFT} / 300 left` }, 'Limit 2 per customer', 'No restocks', 'Ships from Detroit, MI'], 'announce__crawl', 'data-when="live"')}</div>
<header class="header" data-header>
  <a class="logo" href="${B}">${logo}<span class="sr-only">Signal Loss</span></a>
  <nav class="nav" aria-label="Main"><ul>${NAV.map(([n, h]) => `<li><a href="${B}${h === 'index.html' ? '' : h}"${h === file ? ' aria-current="page"' : ''}>${n}</a></li>`).join('')}</ul></nav>
  <button class="bag-btn" type="button" data-cart-open aria-haspopup="dialog" aria-controls="cart">Bag <span class="bag-btn__count mono">(<span data-cart-count aria-live="polite">0</span>)</span><span class="sr-only"> items</span></button>
  <button class="menu-btn" type="button" data-menu-toggle aria-expanded="false" aria-controls="mobile-nav">Menu</button>
</header>
<nav class="mobile-nav" id="mobile-nav" aria-label="Mobile" hidden><ul>${NAV.map(([n, h]) => `<li><a href="${B}${h === 'index.html' ? '' : h}">${n}</a></li>`).join('')}<li><a href="${B}size-guide.html">Size guide</a></li><li><a href="${B}notify.html">Get the text</a></li></ul>
  <a class="mobile-nav__drop" href="${B}shop.html"><img src="${B}img/hero-r4-tall-480.webp" alt="" width="96" height="120" loading="lazy" decoding="async"><span><span class="mono">Drop 07 “Dead Air”</span><span data-when="pre">Opens ${drop.startsAtLabel}</span><span data-when="live">On air · ${LEFT} / 300 left</span></span></a></nav>
<main id="main">
${body}
</main>
<div hidden data-units-all>${products.map((p) => units(p)).join('')}</div>
${footer(file)}
${cartDrawer()}
${sizeSheet()}
${/page-cart/.test(bodyClass) ? exitOffer() : ''}
<script type="speculationrules">{"prefetch":[{"where":{"href_matches":"${B}*"},"eagerness":"moderate"}]}</script>
<script type="module" src="/src/js/main.js"></script>
</body>
</html>`;
}

// one-line sign-up: Text / Email as a text toggle, an underlined field, one button
function notifyForm(id, { full = false } = {}) {
  return `<form class="notify ${full ? 'notify--full' : ''}" data-notify novalidate aria-labelledby="${id}-t">
  <p class="notify__title" id="${id}-t">${full ? '<span class="sr-only">Get the text. </span><span class="notify__sub">One message at 11:55 ET on drop day. Nothing else, ever.</span>' : 'Get the text'}</p>
  <div class="notify__row">
    <fieldset class="notify__switch"><legend class="sr-only">Notify me by</legend>
      <label><input type="radio" name="${id}-via" value="sms" checked data-via><span>Text</span></label><label><input type="radio" name="${id}-via" value="email" data-via><span>Email</span></label>
    </fieldset>
    <label class="sr-only" for="${id}-input" data-notify-label>Mobile number (required)</label>
    <input class="notify__input" id="${id}-input" name="contact" type="tel" inputmode="tel" autocomplete="tel" placeholder="(313) 555-0107" required aria-describedby="${id}-msg" data-notify-input>
    <button class="btn btn--red" type="submit">Notify me</button>
  </div>
  <p class="notify__msg mono" id="${id}-msg" aria-live="polite" data-notify-msg></p>
</form>`;
}

function footer(file = '') {
  return `<footer class="footer">
  <div class="footer__grid wrap">
    <div class="footer__notify">${['index.html', 'notify.html'].includes(file) ? '<p class="footer__k">Next</p>' : notifyForm('ft')}<p class="small muted">Drop ${cat.nextDrop.number} “${esc(cat.nextDrop.title)}” is planned for ${cat.nextDrop.label.split(',')[0]}. Same rules: 300 units, numbered, limit 2.</p></div>
    <nav aria-label="Shop links" class="footer__col"><p class="footer__k">Shop</p><ul><li><a href="${B}shop.html">Drop 07</a></li><li><a href="${B}archive.html">Archive</a></li><li><a href="${B}lookbook.html">Lookbook</a></li><li><a href="${B}cart.html">Bag</a></li></ul></nav>
    <nav aria-label="Help links" class="footer__col"><p class="footer__k">Help</p><ul><li><a href="${B}size-guide.html">Size guide</a></li><li><a href="${B}about.html#shipping">Shipping &amp; returns</a></li><li><a href="${B}notify.html">Raffle &amp; notify</a></li><li><a href="${B}about.html">The 313</a></li></ul></nav>
    <nav aria-label="Social links" class="footer__col"><p class="footer__k">Elsewhere</p><ul><li><a href="#" rel="me">Instagram</a></li><li><a href="#" rel="me">TikTok</a></li><li><a href="#" rel="me">YouTube</a></li></ul></nav>
  </div>
  <div class="footer__mark wrap" aria-hidden="true"><svg viewBox="0 0 1000 152" preserveAspectRatio="xMidYMid meet"><defs><clipPath id="fm-t"><rect width="1000" height="80"/></clipPath><clipPath id="fm-b"><rect y="87" width="1000" height="80"/></clipPath></defs><g font-family="Big Shoulders Display, Impact, sans-serif" font-weight="900" font-size="196" fill="currentColor"><text x="0" y="148" textLength="988" lengthAdjust="spacingAndGlyphs" clip-path="url(#fm-t)">SIGNAL LOSS</text><text x="12" y="148" textLength="988" lengthAdjust="spacingAndGlyphs" clip-path="url(#fm-b)">SIGNAL LOSS</text></g><rect y="80" width="112" height="7" fill="#FF2A1F"/></svg></div>
  <div class="footer__base wrap mono"><p>Eastern Market, Detroit, MI 48207</p><p>© 2026 Signal Loss. Names, reviews and figures on this site are illustrative.</p>${stateSwitch()}</div>
</footer>`;
}

function cartDrawer() {
  return `<div class="drawer" id="cart" role="dialog" aria-modal="true" aria-labelledby="cart-t" hidden data-cart-drawer>
  <div class="drawer__scrim" data-cart-close></div>
  <div class="drawer__panel" tabindex="-1" data-lenis-prevent>
    <div class="drawer__head"><h2 id="cart-t" class="h-sm">Your bag</h2><button class="icon-btn" type="button" data-cart-close aria-label="Close bag">${icon('close')}</button></div>
    <div data-cart-body></div>
  </div>
</div>`;
}
// phones: "+ Add" on a card opens this sheet of sizes instead of a wall of size buttons
function sizeSheet() {
  return `<div class="drawer drawer--sheet" id="sizes-sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-t" hidden data-size-sheet>
  <div class="drawer__scrim" data-sheet-close></div>
  <div class="drawer__panel" tabindex="-1" data-lenis-prevent>
    <div class="drawer__head"><p id="sheet-t" class="sheet-t"><b data-sheet-title></b> <span class="mono" data-sheet-price></span></p><button class="icon-btn" type="button" data-sheet-close aria-label="Close sizes">${icon('close')}</button></div>
    <div class="sheet-sizes" role="group" aria-label="Pick a size" data-sheet-sizes></div>
    <p class="sheet-note small muted" data-sheet-note hidden></p>
  </div>
</div>`;
}

function stateSwitch() {
  return `<div class="state-switch" role="group" aria-label="View the drop as" data-demo><span>View as</span><button type="button" data-demo-state="pre">Countdown</button><button type="button" data-demo-state="t10">Opens in 10s</button><button type="button" data-demo-state="live">Live</button></div>`;
}

function shareOf(p, s) {
  const avail = p.sizes.filter((x) => !p.soldOut.includes(x));
  const w = (x) => cat.shares[x] ?? 0.06;
  const tot = avail.reduce((a, x) => a + w(x), 0);
  return +(w(s) / tot).toFixed(3);
}
function exitOffer() {
  return `<div class="drawer drawer--exit" id="exit" role="dialog" aria-modal="true" aria-labelledby="exit-t" hidden data-exit>
  <div class="drawer__scrim" data-exit-close></div>
  <div class="drawer__panel exit" tabindex="-1">
    <div class="drawer__head"><p class="mono label">Before you tune out</p><button class="icon-btn" type="button" data-exit-close aria-label="Close offer">${icon('close')}</button></div>
    <div class="exit__body">
      <h2 id="exit-t" class="h-md">Get the drop-day text.</h2>
      <p>One message at 11:55 ET on ${drop.startsAtLabel.split(',')[0]}, five minutes before checkout opens. Text-list members also get a <b>Station Sticker Pack free</b> in their first order. No codes to remember, no other messages.</p>
      ${notifyForm('ex')}
      <p class="small muted">Not now? The pack is also free in any bag over $${cat.rewards.tiers[1].at}.</p>
    </div>
  </div>
</div>`;
}

// ---------- product card ----------
function card(p, { sizes, defer = false, feature = false } = {}) {
  // the feature tile (home only) leads with the back print, the piece's whole idea, at two columns by two rows
  if (feature) sizes = '(min-width: 900px) 62vw, 100vw';
  return `<article class="card${feature ? ' card--feature' : ''}" data-product-card data-handle="${p.handle}" data-title="${esc(p.title)}" data-price="${money(p)}">
  <a class="card__media" href="${B}products/${p.handle}.html" tabindex="-1" aria-hidden="true" draggable="false" style="view-transition-name:p-${p.handle}">
    ${pic(`${p.handle}-${feature ? 'back' : 'front'}`, `${p.title}, ${p.colour}${feature ? ', the back print' : ''}`, { cls: 'card__img', sizes, defer })}
    ${pic(`${p.handle}-model`, `${p.title} worn by ${p.model.name}`, { cls: 'card__img card__img--alt', sizes, defer })}
  </a>
  <div class="card__info">
    <h3 class="card__title"><a href="${B}products/${p.handle}.html">${esc(p.title)}</a></h3>
    <p class="card__price mono">${money(p)}</p>
  </div>
  ${units(p)}
  <div class="card__buy" data-when="live">
    <div class="quick" role="group" aria-label="Quick add ${esc(p.title)}">
      ${p.sizes.map((s) => `<button type="button" class="quick__size mono" data-quick-add data-size="${s}" ${p.soldOut.includes(s) ? 'disabled aria-label="' + s + ', sold out"' : `aria-label="Add ${esc(p.title)}, size ${s}"`}>${s === 'One size' ? 'Add · OS' : s}</button>`).join('')}
    </div>
    <button type="button" class="card__add" data-sheet-open aria-haspopup="dialog">+ Add</button>
  </div>
</article>`;
}
function units(p, { big = false } = {}) {
  return `<div class="units ${big ? 'units--big' : ''}" data-units data-handle="${p.handle}" data-total="${p.units}" data-tau="${p.tau}" data-preview-left="${p.previewLeft}">
  <div class="units__bar" aria-hidden="true"><span class="units__fill" style="--left:1"></span><span class="units__ticks"></span></div>
  <p class="units__txt mono"><span data-units-label>${String(p.units).padStart(3, '0')} made</span> <span class="units__state" data-units-state></span></p>
</div>`;
}

// ---------- sections ----------
// three channels through the broadcast shader; CH 1 is the LCP photo (the back print under the Ambassador Bridge)
const HERO_SLIDES = [['hero-r4', 'Top deck over Randolph St, 11:58 PM', 'Marcus from behind on the top deck of a downtown parking garage at night, the full test-card print on the back of the Dead Air Hoodie, the river and the towers beyond'], ['hero-2', 'Woodward and Grand River, 1:40 AM', 'Marcus in the Dead Air Hoodie and Dee in the Test Pattern Tee crossing Woodward at night'], ['hero', 'Riverwalk, 12:20 AM', 'Marcus and Dee on the Riverwalk at night, downtown lit up across the water']];
const hero = () => `<section class="hero" data-hero aria-labelledby="hero-t">
  <div class="hero__media grain" data-signal>
    ${HERO_SLIDES.map(([img, ch, alt], i) => `<figure class="hero__slide ${i ? '' : 'is-on'}" data-signal-slide="CH ${i + 1} · ${esc(ch)}">${i === 0 ? `<picture><source media="(max-width: 699px)" type="image/avif" srcset="${B}img/${img}-tall-480.avif 480w, ${B}img/${img}-tall-800.avif 800w, ${B}img/${img}-tall-928.avif 928w" sizes="100vw" width="928" height="1160"><source media="(max-width: 699px)" type="image/webp" srcset="${B}img/${img}-tall-480.webp 480w, ${B}img/${img}-tall-800.webp 800w, ${B}img/${img}-tall-928.webp 928w" sizes="100vw" width="928" height="1160"><source type="image/avif" srcset="${B}img/${img}-800.avif 800w, ${B}img/${img}-1200.avif 1200w, ${B}img/${img}-1376.avif 1376w, ${B}img/${img}-1920.avif 1920w" sizes="100vw"><img src="${B}img/${img}-1200.webp" srcset="${B}img/${img}-800.webp 800w, ${B}img/${img}-1200.webp 1200w, ${B}img/${img}-1376.webp 1376w, ${B}img/${img}-1920.webp 1920w" sizes="100vw" width="1376" height="774" alt="${esc(alt)}" fetchpriority="high" decoding="async" draggable="false"></picture>` : `<img data-signal-src="${B}img/${img}-1200.webp" width="1376" height="774" alt="${esc(alt)}">`}</figure>`).join('')}
    <canvas class="hero__noise" data-noise width="160" height="90" aria-hidden="true"></canvas>
    <div class="hero__scan" aria-hidden="true"></div>
  </div>
  <div class="hero__inner wrap">
    <div class="hero__meta mono"><p><span class="dot" aria-hidden="true"></span> <span data-signal-ch>CH 1 · ${esc(HERO_SLIDES[0][1])}</span></p><p data-when="pre">Drop ${drop.number} · ${drop.startsAtLabel}</p><p data-when="live" class="red">On air now</p></div>
    <h1 class="sr-only" id="hero-t">Signal Loss Drop ${drop.number}, ${drop.title}: ${drop.units} numbered pieces, ${drop.startsAtLabel}. Made in the 313. Gone when it's gone.</h1>
    <div class="hero__foot">
      <p class="hero__title glitch" aria-hidden="true">Dead Air</p>
      <div class="count" data-countdown data-start="${drop.startsAt}">
        <p class="count__time" data-when="pre" aria-hidden="true"><span class="count__grp"><span data-cd="d">00</span><span class="count__lab mono">Days</span></span><span class="count__sep">:</span><span class="count__grp"><span data-cd="h">00</span><span class="count__lab mono">Hrs</span></span><span class="count__sep">:</span><span class="count__grp"><span data-cd="m">00</span><span class="count__lab mono">Min</span></span><span class="count__sep">:</span><span class="count__grp"><span data-cd="s">00</span><span class="count__lab mono">Sec</span></span></p>
        <p class="sr-only" data-when="pre" data-cd-sr aria-live="off">Drop 07 opens ${drop.startsAtLabel}.</p>
        <p class="count__left" data-when="live"><span class="count__n">${LEFT}</span><span class="count__of mono"><span class="onair" aria-hidden="true"></span>of 300 left<br>limit 2 each</span></p>
      </div>
      <div class="hero__side">
        <p class="hero__blurb">${esc(drop.blurb)}</p>
        <div data-when="pre">${notifyForm('hero')}</div>
        <p class="hero__cta"><a class="btn btn--red" href="#drop" data-when="live">Shop the drop ${ARROW}</a><a class="link-arrow" href="#drop" data-when="pre">See the six pieces ${ARROW}</a></p>
      </div>
    </div>
  </div>
</section>
${crawl(['Dead Air', '07 / 300', { html: '<span data-when="pre">Tune in Fri 12:00 ET</span><span data-when="live">On air now</span>' }, 'Limit 2', 'Numbered by hand', 'Detroit'], 'crawl--big')}`;

const dropGrid = () => `<section class="drop wrap" id="drop" aria-labelledby="drop-t">
  <div class="sec-head"><h2 id="drop-t" class="h-lg">The drop</h2><p class="sec-head__meta mono"><span data-when="pre">Six pieces · numbered 001–300 · unlocks ${drop.startsAtLabel}</span><span data-when="live">On air · ${LEFT} / 300 left · numbered · limit 2</span></p></div>
  <div class="grid-cards grid-cards--home">${products.map((p, i) => card(p, { defer: true, feature: i === 0 })).join('')}</div>
</section>`;

function dial({ full = false } = {}) {
  const f0 = 87.5, f1 = 108.5;
  const ticks = [];
  // the band is 88-108; the scale itself runs on past both ends (dim, unnumbered) so the dial is never half empty
  for (let i = -40; i <= 140; i++) {
    const f = 88 + i * 0.2;
    const band = i >= 0 && i <= 100;
    const major = band && i % 10 === 0;
    ticks.push(`<span class="scale__tick${major ? ' is-major' : ''}${band ? '' : ' is-out'}" style="--x:${(((f - f0) / (f1 - f0)) * 100).toFixed(3)}%">${major ? `<b>${Math.round(f)}</b>` : ''}</span>`);
  }
  return `<section class="dial ${full ? 'dial--full' : ''}" aria-labelledby="dial-t" data-dial data-f0="${f0}" data-f1="${f1}">
  <div class="dial__head wrap">
    ${full ? `<h1 id="dial-t" class="h-lg">Lookbook</h1>` : `<h2 id="dial-t" class="h-lg">Tune in</h2>`}
    <p class="dial__help small">Drag the picture or the dial. Six stations, six places in Detroit, shot the week before the drop.</p>
    <button class="textbtn" type="button" data-dial-listview aria-pressed="false">List view</button>
  </div>
  <div class="dial__stage grain" data-dial-stage>
    <div class="dial__track" data-dial-track>
      ${stations.map((s, i) => `<figure class="dial__frame" data-station="${s.freq}" style="--focusn:${(((hotspots[s.img]||[{x:50}]).reduce((a,h)=>a+h.x,0)/((hotspots[s.img]||[1]).length))/100).toFixed(3)};--fy:${s.fy ?? 0.5}" aria-roledescription="slide" aria-label="${i + 1} of ${stations.length}: ${esc(s.place)}">
        ${pic(s.img, `Lookbook, ${s.place}, ${s.time}`, { widths: [800, 1200, 1376], w: 1376, h: 774, sizes: '100vw', lazy: i > 0 || !full ? true : false, fetch: full && !i ? 'high' : '', defer: i > 0 })}
        ${(hotspots[s.img] || []).map((h) => `<a class="hotspot" href="${B}products/${h.handle}.html" style="--x:${(h.x / 100).toFixed(3)};--y:${(h.y / 100).toFixed(3)}" tabindex="-1" draggable="false" aria-label="${esc(P[h.handle].title)}, ${money(P[h.handle])}"><span class="hotspot__dot" aria-hidden="true"></span><span class="hotspot__tip">${esc(P[h.handle].title)} <span class="mono">${money(P[h.handle])}</span></span></a>`).join('')}
        <figcaption class="sr-only">${esc(s.place)}, ${esc(s.time)}. Wearing ${(hotspots[s.img] || []).map((h) => P[h.handle].title).join(', ')}.</figcaption>
      </figure>`).join('')}
    </div>
    <canvas class="dial__noise" data-noise-dial width="160" height="100" aria-hidden="true"></canvas>
    <div class="dial__scan" aria-hidden="true"></div>
    <p class="dial__readout mono" aria-live="polite" data-dial-readout><span class="dial__fm"><b data-dial-freq>${stations[0].freq.toFixed(1)}</b> FM</span> <span data-dial-place>${esc(stations[0].place)} · ${esc(stations[0].time)}</span></p>
    <p class="dial__sig mono" aria-hidden="true"><span>SIG</span><span class="dial__sigbars" data-dial-sig><i></i><i></i><i></i><i></i><i></i></span></p>
  </div>
  <div class="dial__controls wrap">
    <button class="dial__step mono" type="button" data-dial-prev aria-label="Previous station">←</button>
    <div class="scale" data-dial-scale role="slider" tabindex="0" aria-label="Tuning dial, FM frequency" aria-valuemin="88.1" aria-valuemax="106.7" aria-valuenow="${stations[0].freq}" aria-valuetext="${stations[0].freq} FM, ${esc(stations[0].place)}">
      <div class="scale__strip" data-dial-strip>${ticks.join('')}${stations.map((s) => `<span class="scale__station" style="--x:${(((s.freq - f0) / (f1 - f0)) * 100).toFixed(3)}%" aria-hidden="true"><b>${s.freq.toFixed(1)}</b></span>`).join('')}</div>
      <span class="scale__needle" aria-hidden="true"></span>
    </div>
    <button class="dial__step mono" type="button" data-dial-next aria-label="Next station">→</button>
  </div>
  <ol class="dial__list wrap" data-dial-list hidden>
    ${stations.map((s) => `<li class="dial__li"><span class="mono red">${s.freq.toFixed(1)} FM</span>${pic(s.img, `Lookbook, ${s.place}`, { widths: [800, 1200, 1376], w: 1376, h: 774, sizes: '(min-width:900px) 50vw, 100vw' })}<p><b>${esc(s.place)}</b> · <span class="mono">${esc(s.time)}</span></p><p class="small">Wearing ${(hotspots[s.img] || []).map((h) => `<a href="${B}products/${h.handle}.html">${esc(P[h.handle].title)}</a>`).join(', ')}</p></li>`).join('')}
  </ol>
</section>`;
}

const MANIFESTO = `A garage off Conant, one screen, and a radio that lost the station every night after three. Every drop is 300 units, numbered by hand, and when the signal drops, the drop is over.`;
const manifesto = () => `<section class="manifesto" aria-labelledby="man-t"><div class="wrap manifesto__grid">
  <h2 id="man-t" class="manifesto__k mono red">The 313 / Transmission</h2>
  <p class="manifesto__text" data-typeon>${MANIFESTO}</p>
  <p class="manifesto__more"><a class="link-arrow" href="${B}about.html">Who makes it, and the six stations on the map ${ARROW}</a></p>
  <figure class="manifesto__fig">${pic('dead-air-hoodie-detail', 'The woven tag at the hem of a Dead Air Hoodie, numbered 041 of 080, under the two-colour front print', { sizes: '(min-width: 900px) 30vw, 60vw', defer: true })}<figcaption class="mono">Fig. 2, 041/080. Every tag is numbered at packing.</figcaption></figure>
</div></section>`;

const soldSecs = (t) => { const [m, s] = t.split(':').map(Number); return m * 60 + s; };
const MAXS = Math.max(...archive.map((a) => soldSecs(a.soldOutIn)));
const soldSr = (t) => { const [m, s] = t.split(':').map(Number); return `${m} minute${m === 1 ? '' : 's'} ${s} second${s === 1 ? '' : 's'}`; };
const archiveStrip = () => `<section class="archive-strip" aria-labelledby="arc-t"><div class="wrap">
  <div class="sec-head"><h2 id="arc-t" class="h-lg">Off air</h2><p class="sec-head__meta mono">Six drops, 1,800 pieces, none restocked <span class="drag-cue" aria-hidden="true">← drag →</span></p></div></div>
  <div class="archive-strip__row" role="region" aria-label="Past drops, scroll sideways" tabindex="0">
  ${archive.map((a) => `<article class="arc-card"><div class="arc-card__img">${pic(`arc-${a.number}`, `Drop ${a.number}, ${a.title}`, { sizes: '(min-width: 900px) 19vw, 60vw', defer: true })}</div><p class="arc-card__n">${a.number}</p><h3 class="arc-card__t">${esc(a.title)}</h3><p class="mono small arc-card__d">${new Date(a.date + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} · ${a.units} units</p><p class="arc-card__out mono"><span aria-hidden="true">Sold out in</span><b aria-hidden="true">${a.soldOutIn}</b><span class="sr-only">Sold out in ${soldSr(a.soldOutIn)}.</span></p><p class="small arc-card__note">${esc(a.note)}</p></article>`).join('')}
  <a class="arc-card arc-card--more" href="${B}archive.html" draggable="false"><span class="h-sm">The full log</span>${ARROW}</a>
  </div>
</section>`;

// ---------- pages ----------
const pages = [];

pages.push({ file: 'index.html', title: 'Signal Loss — Drop 07 “Dead Air”, Fri Dec 11, 12:00 ET', desc: 'Drop-based streetwear from Detroit. Drop 07 “Dead Air”: six pieces, 300 numbered units, Friday 12:00 ET. Made in the 313. Gone when it\'s gone.', bodyClass: 'page-home', body: hero() + dropGrid() + dial() + manifesto() + archiveStrip() });

// shop / collection
const TYPES = { Hoodie: 'tops', 'T-Shirt': 'tops', 'Long Sleeve': 'tops', Jacket: 'outerwear', Pants: 'bottoms', Headwear: 'headwear' };
const FILTERS = [['all', 'All'], ['tops', 'Tops'], ['bottoms', 'Bottoms'], ['outerwear', 'Outerwear'], ['headwear', 'Headwear']];
pages.push({ file: 'shop.html', title: 'Shop Drop 07 — Signal Loss', desc: 'Every piece in Drop 07 “Dead Air” with units left, plus the sold-out archive.', bodyClass: 'page-shop', body: `
<section class="coll wrap" aria-labelledby="coll-t">
  <div class="coll__head"><h1 id="coll-t" class="h-xl" aria-label="Drop 07, Dead Air">Drop 07 <span class="coll__slash">/</span> Dead Air</h1><p class="coll__lede">All six, side by side. Each one is numbered on its tag, 300 pieces in all, limit two per person, and nothing comes back once it's gone.</p></div>
  <div class="coll__bar">
    <div class="filters" role="group" aria-label="Show">${FILTERS.map(([v, l], i) => `<button type="button" class="filters__b" data-filter="${v}" aria-pressed="${i === 0}">${l} <span class="mono">${v === 'all' ? products.length : products.filter((p) => TYPES[p.productType] === v).length}</span></button>`).join('')}</div>
    <p class="coll__count mono" aria-live="polite"><span data-count>6 pieces</span> · <span data-when="pre">unlocks ${drop.startsAtLabel}</span><span data-when="live">${LEFT} / 300 left</span></p>
  </div>
  <h2 class="sr-only">Pieces in Drop 07</h2>
  <div class="grid-cards" data-coll-grid>${products.map((p, i) => card(p, { defer: i > 2 }).replace('data-product-card', `data-product-card data-type="${TYPES[p.productType]}"`)).join('')}</div>
  <p class="coll__past"><a class="link-arrow" href="${B}archive.html">Past drops, and how fast they went ${ARROW}</a></p>
</section>` });

// product pages
const STUDIO_BACK = ['dead-air-hoodie', 'off-air-work-jacket']; // real backs, shot flat and cut out like the fronts
const MODEL_CAP = (p) => (oneSize(p) ? `${p.model.name}, ${p.model.height}` : `${p.model.name} is ${p.model.height}, ${p.model.weight}, wears ${p.model.wears}`);
for (const p of products) {
  const r = REVIEWS[p.handle];
  const fourth = { 'dead-air-hoodie': 'Back, the full test card', 'off-air-work-jacket': 'Back', 'test-pattern-tee': 'Woodward and Grand River, 1:40 AM', 'carrier-wave-cargo': 'People Mover platform, 9:25 PM', '313-khz-beanie': 'Belle Isle, 6:15 AM', 'station-id-long-sleeve': 'Eastern Market, 11:20 PM' }[p.handle] || 'Back';
  const imgs = [['front', `${p.title}, ${p.colour}`, `Front · ${p.colour}`], ['model', `${p.title} on ${p.model.name}`, MODEL_CAP(p)], ['detail', `${p.title}, print and fabric close up`, 'Up close'], ['back', `${p.title}, ${fourth.toLowerCase()}`, fourth]];
  const ldjson = { '@context': 'https://schema.org', '@type': 'Product', name: p.title, sku: p.sku, color: p.colour, brand: { '@type': 'Brand', name: 'Signal Loss' }, description: p.description, image: `${SITE}img/${p.handle}-front-1200.webp`, offers: { '@type': 'Offer', price: p.priceRange.minVariantPrice.amount, priceCurrency: 'USD', availability: 'https://schema.org/PreOrder', availabilityStarts: drop.startsAt } };
  pages.push({
    file: `products/${p.handle}.html`, title: `${p.title} — ${money(p)} — Signal Loss Drop 07`, desc: `${p.description.slice(0, 150)}`, bodyClass: 'page-product',
    preload: `<link rel="preload" as="image" type="image/avif" imagesrcset="${[480, 800, 1200].map((w) => `${B}img/${p.handle}-front-${w}.avif ${w}w`).join(', ')}" imagesizes="(min-width: 900px) 55vw, 100vw">`,
    body: `
<div class="pdp wrap" data-pdp data-handle="${p.handle}" data-title="${esc(p.title)}" data-price="${p.priceRange.minVariantPrice.amount}" data-limit="${cat.shop.perCustomerLimit}" data-img="${B}img/${p.handle}-front-480.webp" data-url="${B}products/${p.handle}.html">
  <nav class="crumbs mono small" aria-label="Breadcrumb"><ol><li><a href="${B}">Signal Loss</a></li><li><a href="${B}shop.html">Drop 07</a></li><li aria-current="page">${esc(p.title)}</li></ol></nav>
  <section class="gallery" aria-label="${esc(p.title)} images" data-gallery>
    <div class="gallery__main">${imgs.map(([v, alt, cap], i) => `<figure class="gallery__slide" id="g-${v}" ${i ? 'hidden' : ''} data-slide><div class="gallery__img ${v === 'front' || (v === 'back' && STUDIO_BACK.includes(p.handle)) ? 'is-studio' : v === 'detail' ? '' : 'grain'}"${i ? '' : ` style="view-transition-name:p-${p.handle}"`}>${pic(`${p.handle}-${v}`, alt, { lazy: i > 0, sizes: '(min-width: 900px) 55vw, 100vw', fetch: i ? '' : 'high' })}</div><figcaption class="gallery__cap mono">${String(i + 1).padStart(2, '0')} · ${esc(cap)}</figcaption></figure>`).join('')}</div>
    <div class="gallery__thumbs" role="group" aria-label="Choose image">${imgs.map(([v], i) => `<button type="button" class="thumb" data-thumb="${i}" aria-pressed="${i === 0}" aria-label="Show image ${i + 1}: ${v === 'model' ? 'worn, in scale' : v}">${pic(`${p.handle}-${v}`, '', { widths: [240, 480], sizes: '96px' })}</button>`).join('')}</div>
  </section>
  <section class="buy" aria-labelledby="pt" data-buy-col>
    <p class="mono small buy__sku">${p.sku} · Drop 07 / Dead Air · ${p.colour}</p>
    <h1 id="pt" class="buy__title">${esc(p.title)}</h1>
    <p class="buy__price mono">${money(p)}</p>
    ${units(p, { big: true })}
    <p class="buy__limit mono small">Limit ${cat.shop.perCustomerLimit} · tag numbered at packing ${tag('###', String(p.units).padStart(3, '0'))}</p>
    <form class="buy__form" data-buy novalidate>
      <fieldset class="sizes ${oneSize(p) ? 'sizes--one' : ''}"><legend class="sizes__legend"><span>Size</span>${oneSize(p) ? '' : ` <button type="button" class="link small" data-guide-open aria-haspopup="dialog" aria-controls="guide">Size guide</button>`}</legend>
        <div class="sizes__row">${p.sizes.map((s) => `<label class="size ${p.soldOut.includes(s) ? 'is-out' : ''}"><input type="radio" name="size" value="${s}" data-share="${p.soldOut.includes(s) ? 0 : shareOf(p, s)}" ${p.soldOut.includes(s) ? 'disabled' : ''} ${oneSize(p) ? 'checked' : ''}><span class="mono">${s}</span>${p.soldOut.includes(s) ? '<span class="sr-only">, sold out</span>' : ''}</label>`).join('')}</div>
        ${p.soldOut.length ? `<p class="small muted">${p.soldOut.join(', ')} ${p.soldOut.length > 1 ? 'go' : 'goes'} by raffle to the text list, never to a bot. <a href="${B}notify.html">Enter the raffle</a>.</p>` : ''}
        <p class="sizes__low mono small" data-low aria-live="polite"></p>
        <p class="sizes__err small red" data-size-err aria-live="assertive"></p>
      </fieldset>
      ${oneSize(p) ? `<p class="fit__one small">${esc(p.fit.label)}.</p>` : `<div class="fit" aria-labelledby="fit-t">
        <p id="fit-t" class="fit__t"><span class="mono">Fit</span> <span>${esc(p.fit.label)}. True to size for ${p.fit.trueToSize}% of <a href="#reviews">${p.fit.reviews} fit notes</a>. <span class="muted">${p.model.name} is ${p.model.height} and wears ${p.model.wears}.</span></span></p>
        <div class="fit__bar" role="img" aria-label="Fit from ${p.fit.reviews} notes: ${p.fit.small}% say it runs small, ${p.fit.trueToSize}% true to size, ${p.fit.large}% runs large"><span style="--w:${p.fit.small}%"></span><span style="--w:${p.fit.trueToSize}%" class="is-main"></span><span style="--w:${p.fit.large}%"></span></div>
        <p class="fit__ends mono" aria-hidden="true"><span>Runs small</span><span>True</span><span>Runs large</span></p>
      </div>`}
      <div class="buy__row">
        <div class="stepper" role="group" aria-label="Quantity" data-when="live"><button type="button" class="stepper__b" data-step="-1" aria-label="One fewer">−</button><input class="mono" type="number" inputmode="numeric" name="qty" value="1" min="1" max="${cat.shop.perCustomerLimit}" aria-label="Quantity, limit ${cat.shop.perCustomerLimit}" data-qty><button type="button" class="stepper__b" data-step="1" aria-label="One more">+</button></div>
        <button class="btn btn--red btn--block" type="submit" data-atc data-when="live">Add to bag · <span class="mono">${money(p)}</span></button>
        <a class="btn btn--ghost btn--block" href="${B}notify.html" data-when="pre">Opens Fri 12:00 ET · get the text</a>
      </div>
    </form>
    <p class="buy__sold small" data-sold-note>Off air. Sold-out pieces never restock. <a href="${B}notify.html">Get the text for Drop ${cat.nextDrop.number}</a> or <a href="${B}archive.html">see what went before</a>.</p>
    <p class="ship mono"><span data-delivery>Ships from Detroit.</span> <span data-cutoff></span></p>
    <div class="acc">
      <details><summary>Details</summary><p>${esc(p.description)}</p><ul>${p.details.map((d) => `<li>${esc(d).replace('###', '<span class="mono">###</span>')}</li>`).join('')}</ul></details>
      <details><summary>Care</summary><p>Cold wash inside out, hang dry. Low tumble if you must. Don't iron the print.</p></details>
      <details><summary>Shipping &amp; returns</summary><p>Ships from our studio near Eastern Market, Detroit. USPS Ground Advantage (2–5 business days), free over $${cat.rewards.tiers[0].at}, or UPS 2nd Day. Returns and size swaps are free within 30 days; drop pieces can't be exchanged into a later drop.</p></details>
    </div>
  </section>
</div>
<div class="pdp-more wrap">
  <section class="notes" id="reviews" aria-labelledby="rv-t">
    <div class="notes__head"><h2 id="rv-t" class="h-md">Fit notes</h2><p class="small muted">${esc(p.fit.source)}, so these come from people who wore it. ${p.fit.reviews} notes, ${p.fit.rating} out of 5. We answer every one under 4.</p></div>
    <ul class="notes__list">${r.map(([, city, stars, fit, text, reply]) => `<li class="note"><p class="note__top mono"><span class="note__stars" aria-label="${stars} out of 5">${'★'.repeat(stars)}<span class="note__off">${'★'.repeat(5 - stars)}</span></span><span>${esc(fit)}</span><span>${esc(city)}</span></p><p>${esc(text)}</p>${reply ? `<p class="note__reply small"><b>${esc(reply.split(': ')[0])}:</b> ${esc(reply.split(': ').slice(1).join(': ').replace(/sent [A-Z][a-z]+ a/, 'sent a'))}</p>` : ''}</li>`).join('')}</ul>
  </section>
  <section class="related" aria-labelledby="rel-t"><h2 id="rel-t" class="h-md">Also in Drop 07</h2><ul class="related__row">${products.filter((x) => x.handle !== p.handle).map((x) => `<li><a class="mini" href="${B}products/${x.handle}.html">${pic(`${x.handle}-front`, '', { widths: [240, 480], sizes: '(min-width: 900px) 16vw, 40vw', cls: 'mini__img', vt: `p-${x.handle}` })}<span class="mini__t">${esc(x.title)}</span><span class="mono">${money(x)}</span></a></li>`).join('')}</ul></section>
</div>
<div class="sticky-atc" data-sticky-atc aria-hidden="true">
  <p class="sticky-atc__t"><b>${esc(p.title)}</b> <span class="mono">${money(p)}</span></p>
  <button class="btn btn--red" type="button" data-sticky-go data-when="live" tabindex="-1">Choose size</button>
  <a class="btn btn--ghost" href="${B}notify.html" data-when="pre" tabindex="-1">Get the text</a>
</div>
${oneSize(p) ? '' : `<div class="drawer drawer--guide" id="guide" role="dialog" aria-modal="true" aria-labelledby="guide-t" hidden data-guide>
  <div class="drawer__scrim" data-guide-close></div>
  <div class="drawer__panel" tabindex="-1" data-lenis-prevent>
    <div class="drawer__head"><h2 id="guide-t" class="h-sm">Size guide · ${esc(p.title)}</h2><button class="icon-btn" type="button" data-guide-close aria-label="Close size guide">${icon('close')}</button></div>
    ${guideBody(p)}
  </div>
</div>`}
<script type="application/ld+json">${JSON.stringify(ldjson)}</script>` });
}
function guideBody(p) {
  return `<div class="guide" data-guide-body>
  <div class="guide__unit" role="group" aria-label="Units"><button type="button" class="textbtn" data-unit="in" aria-pressed="true">Inches</button><button type="button" class="textbtn" data-unit="cm" aria-pressed="false">Centimetres</button></div>
  ${measureSvg(p)}
  <table class="guide__table mono"><caption class="sr-only">${esc(p.title)} garment measurements, laid flat</caption><thead><tr><th scope="col">Size</th>${p.measure.cols.map((c, i) => `<th scope="col"><span class="red">${'ABC'[i]}</span> ${esc(c)}</th>`).join('')}</tr></thead>
  <tbody>${Object.entries(p.measure.rows).map(([s, v]) => `<tr${s === p.model.wears ? ' class="is-model"' : ''}><th scope="row">${s}${s === p.model.wears ? ` <span class="small">(${p.model.name})</span>` : ''}</th>${v.map((n) => `<td data-in="${n}">${n}</td>`).join('')}</tr>`).join('')}</tbody></table>
  <p class="small">Measured flat on the garment, not the body. ${esc(p.fit.label)}. Between sizes? ${p.fit.large > p.fit.small ? 'Size down for a closer fit.' : p.fit.small > p.fit.large ? 'Size up.' : 'Take your usual size.'}</p>
</div>`;
}

// lookbook contact sheet: one roll of eight frames, edge numbers, the campaign picks circled in grease pencil
const FRAMES = [['hero-r4-b', 2, 'wide', 'Top deck over Randolph St, 11:52 PM', 'dead-air-hoodie'], ['lb-2', 4, 'st', 'pick'], ['day-market', 7, 'wide', 'Eastern Market, Sat 2:10 PM, the day after', 'off-air-work-jacket'], ['dead-air-hoodie-model', 9, 'vert', 'Marcus against a roll-down shutter, Gratiot Ave', 'dead-air-hoodie'], ['test-pattern-tee-model', 12, 'vert', 'Dee on the fence line, Eastern Market', 'test-pattern-tee'], ['lb-4', 15, 'st', 'pick'], ['pm-close', 16, 'wide', 'People Mover, Times Square, 9:31 PM', 'test-pattern-tee'], ['lb-6', 23, 'st']];
const PENCIL = ['M8 52 C 4 20, 60 4, 150 6 C 240 8, 296 24, 292 54 C 288 88, 220 100, 140 98 C 60 96, 6 84, 10 50 C 12 40, 20 30, 34 24', 'M14 46 C 10 16, 90 2, 160 4 C 236 6, 294 30, 288 60 C 282 90, 200 102, 130 96 C 50 90, 4 76, 12 44', 'M6 58 C 2 26, 70 6, 148 8 C 232 10, 298 20, 294 50 C 290 84, 230 98, 150 100 C 66 102, 10 92, 8 60 L 12 40'];
const sheet = () => `<section class="sheet wrap" aria-labelledby="sheet-t">
  <div class="sheet__head"><h2 id="sheet-t" class="h-md">Contact sheet</h2><p class="sheet__credits mono small"><span>Drop 07 “Dead Air” · Detroit · Nov 2026</span><span>Cast: Marcus, Dee, Andre</span><span>Styling: Renee Castillo</span></p></div>
  <ol class="film">
  ${FRAMES.map(([img, n, kind, a, b], i) => {
    const st = stations.find((s) => s.img === img);
    const pick = a === 'pick' || b === 'pick';
    const look = st ? (hotspots[img] || []).map((h) => `<a href="${B}products/${h.handle}.html">${esc(P[h.handle].title)}</a>`).join(', ') : `<a href="${B}products/${b}.html">${esc(P[b].title)}</a> · ${money(P[b])}`;
    return `<li class="film__frame ${kind === 'vert' ? 'is-vert' : ''} ${pick ? 'is-pick' : ''}">
      <a class="film__img" href="${st ? `${B}lookbook.html#f${st.freq.toFixed(1)}` : `${B}products/${b}.html`}" tabindex="-1" aria-hidden="true" draggable="false"><span class="film__win grain">${st || kind === 'wide' ? pic(img, '', { widths: [800, 1200, 1376], w: 1376, h: 774, sizes: '(min-width: 900px) 24vw, 50vw', defer: true }) : pic(img, '', { widths: [480, 800, 1200], sizes: '(min-width: 900px) 18vw, 40vw', defer: true })}</span>${pick ? `<svg class="film__pencil" viewBox="0 0 300 104" preserveAspectRatio="none" aria-hidden="true"><path d="${PENCIL[i % 3]}"/></svg>` : ''}</a>
      <p class="film__edge mono" aria-hidden="true"><span>SL 07</span><span>▸ ${n}${kind === 'vert' ? 'A' : ''}</span></p>
      <p class="film__cap"><span class="mono">${st ? `${st.freq.toFixed(1)} FM` : kind === 'wide' ? `${n}` : `${n}A`}</span> ${esc(st ? `${st.place} · ${st.time}` : a)}${pick ? ' <span class="film__pick mono">Campaign</span>' : ''}</p>
      <p class="film__look small">${st ? `Wearing ${look}` : look}</p>
    </li>`; }).join('')}
  </ol>
</section>`;
pages.push({ file: 'lookbook.html', title: 'Lookbook, Drop 07 “Dead Air” — Signal Loss', desc: 'Six stations, six places in Detroit. Tune through the Drop 07 lookbook and shop each look.', bodyClass: 'page-lookbook', preload: `<link rel="preload" as="image" type="image/avif" imagesrcset="${[800, 1200, 1376].map((w) => `${B}img/${stations[0].img}-${w}.avif ${w}w`).join(', ')}" imagesizes="100vw" fetchpriority="high">`, body: dial({ full: true }) + sheet() });

// archive: a sell-out log, one row per drop; open a row for what we changed after
pages.push({ file: 'archive.html', title: 'Archive: every Signal Loss drop — Signal Loss', desc: 'Six drops, 1,800 numbered pieces, none restocked. How fast each one went and what we changed after.', bodyClass: 'page-archive', body: `
<section class="wrap arc" aria-labelledby="arc-h"><p class="mono label">Archive</p><h1 id="arc-h" class="h-xl">Off air</h1><p class="coll__lede">Every drop we've done, how long it lasted and what we changed after. Nothing here comes back; the patterns sometimes do.</p>
<div class="arc__cols mono" aria-hidden="true"><span>Drop</span><span></span><span></span><span>Went on air</span><span>Sold out in</span></div>
<ol class="arc__log">${archive.map((a) => `<li class="arc__row"><details><summary>
  <span class="arc__n">${a.number}</span>
  <span class="arc__thumb" aria-hidden="true">${pic(`arc-${a.number}`, '', { sizes: '80px', widths: [240, 480, 800], defer: true })}</span>
  <span class="arc__name"><span class="arc__t">${esc(a.title)}</span><span class="mono small">${a.units} units, numbered</span></span>
  <span class="arc__date mono">${new Date(a.date + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}</span>
  <span class="arc__time"><b class="mono" aria-hidden="true">${a.soldOutIn}</b><span class="sr-only">Sold out in ${soldSr(a.soldOutIn)}.</span><span class="arc__bar" style="--t:${(soldSecs(a.soldOutIn) / MAXS).toFixed(3)}" aria-hidden="true"></span></span>
  <span class="arc__plus" aria-hidden="true"></span>
</summary>
<div class="arc__more"><div class="arc__img">${pic(`arc-${a.number}`, `Drop ${a.number}, ${a.title}`, { sizes: '(min-width: 900px) 240px, 40vw', widths: [240, 480, 800] })}</div><div><p class="mono label">What we changed after</p><p class="arc__note">${esc(a.note)}</p></div></div>
</details></li>`).join('')}</ol></section>` });

pages.push({ file: 'size-guide.html', title: 'Size guide — Signal Loss', desc: 'Garment measurements for every Drop 07 piece, laid flat, in inches and centimetres, with what our models wear.', bodyClass: 'page-guide', body: `
<section class="wrap sg" aria-labelledby="sg-h"><p class="mono label">Help</p><h1 id="sg-h" class="h-xl">Size guide</h1><p class="coll__lede">Measured flat on the garment, not the body. Lay a piece you already like on a table and compare. Fit scores come from fit notes on the same blank in earlier drops.</p>
${products.filter((p) => !oneSize(p)).map((p) => `<article class="sg__item" aria-labelledby="sg-${p.handle}"><h2 id="sg-${p.handle}" class="h-md"><a href="${B}products/${p.handle}.html">${esc(p.title)}</a></h2><p class="small">Runs true to size for ${p.fit.trueToSize}% of ${p.fit.reviews} fit notes · ${esc(p.fit.label)}</p>${guideBody(p).replace(/id="ah"/g, `id="ah-${p.handle}"`).replace(/url\(#ah\)/g, `url(#ah-${p.handle})`)}</article>`).join('')}
</section>` });

// The 313: the map is the centrepiece (six stations, each tunes the lookbook), then the drop log, credits, shipping
const LOG = [['T−14 days', 'The lookbook goes up.', 'The text list opens the same day. You get one text, on drop day, and nothing else.'], ['11:55 ET', 'The text goes out.', 'Five minutes before the drop, with the link. Raffle winners for the scarce sizes already have theirs.'], ['12:00 ET', 'On air.', 'The countdown flips to live: 300 numbered units, limit 2 per customer, guest checkout, no accounts.'], ['Sold out', 'Off air.', 'The drop moves to the archive with the time it took. We don\'t restock; the pattern sometimes comes back, the piece doesn\'t.']];
const CREDITS = [['Pattern & cut', 'Renee Castillo'], ['Screens & ink', 'Omari Wells'], ['Drops, raffle, the text list', 'Tasha Greer'], ['Packing, shipping, returns', 'Luis Ocampo']];
const SHIP = [['Dispatch', 'Same day for orders by 2:00 PM ET on a business day. No dispatch on weekends or USPS holidays.'], ['Ground', 'USPS Ground Advantage, 2–5 business days. Free over $' + cat.rewards.tiers[0].at + ', otherwise $' + cat.rewards.shipFlat + '.'], ['Express', 'UPS 2nd Day, $14.'], ['Canada', 'Flat $18.'], ['In the bag', `A free sticker pack over $${cat.rewards.tiers[1].at}; 10% off the bag over $${cat.rewards.tiers[2].at}.`], ['Returns', 'Free returns and size swaps within 30 days: email returns@signalloss.example and Luis sends a label.']];
pages.push({ file: 'about.html', title: 'The 313 — who makes Signal Loss', desc: 'Four people, one screen, all of it inside Detroit city limits. The six stations Drop 07 was shot at, how a drop works, shipping and returns.', bodyClass: 'page-about', body: `
<section class="wrap about" aria-labelledby="ab-h"><p class="mono label red">The 313</p><h1 id="ab-h" class="h-xl">Made in the 313.<br>Gone when it's gone.</h1>
<div class="about__story"><p class="about__lede">It started in a one-car garage off Conant in 2025: one screen, a second-hand four-pallet press and a radio on the shelf that lost the station every night after three. Omari printed, Renee cut, and the first drop of 300 hoodies sold out before the ink smell left the garage.</p>
<p>It's still the same garage. Everything is cut, sewn or printed inside city limits, every tag is numbered by hand at the packing table, and a drop ends when the last piece goes. No restocks, no sizes held back for friends, no resale bots. If you missed it, the pattern might come back. The piece won't.</p></div></section>
<figure class="about__studio grain">${pic('day-studio', 'Inside the garage studio off Conant in daylight: the press, a drying rack of bone hoodies, screens against the wall, the roll-up door open to a snowy alley', { widths: [800, 1200, 1376], w: 1376, h: 774, sizes: '100vw' })}<figcaption class="mono small wrap">The garage off Conant, a Tuesday in December, 10:40 AM. One screen, one press, the door open for the fumes.</figcaption></figure>
<section class="stations" aria-labelledby="st-h"><div class="wrap">
  <div class="sec-head"><h2 id="st-h" class="h-md">Six stations</h2><p class="sec-head__meta mono">Where Drop 07 was shot · pick one to tune the lookbook to it</p></div>
  <figure class="stations__map">${detroitMap({ plotted: true })}<figcaption class="mono small">Fig. 1, Detroit as we hear it. Not to scale.</figcaption></figure>
  <ol class="plates">${stations.map((s) => `<li><a class="plate" href="${B}lookbook.html#f${s.freq.toFixed(1)}"><span class="plate__img grain">${pic(s.img, '', { widths: [800, 1200, 1376], w: 1376, h: 774, sizes: '(min-width: 900px) 16vw, 45vw' })}</span><span class="plate__f mono">${s.freq.toFixed(1)}</span><span class="plate__p">${esc(s.place)}</span><span class="plate__t mono">${esc(s.time)}</span></a></li>`).join('')}</ol>
</div></section>
<section class="wrap about__two">
  <div><h2 class="h-md">How a drop works</h2><ol class="log">${LOG.map(([t, h, d]) => `<li><span class="log__t mono">${t}</span><p><b>${h}</b> ${d}</p></li>`).join('')}</ol></div>
  <div><h2 class="h-md">Who</h2><div class="about__work">
<figure>${pic('day-press', 'Two inky hands pulling a red squeegee across the screen, the colour-bars print coming up on a bone hoodie', { widths: [800, 1200], w: 1376, h: 774, sizes: '(min-width: 900px) 22vw, 92vw' })}<figcaption class="mono small">Omari pulls every print by hand.</figcaption></figure>
<figure>${pic('day-tag', 'A hand writing 041/080 on a woven tag at the hem of a folded hoodie', { widths: [800, 1200], w: 1376, h: 774, sizes: '(min-width: 900px) 22vw, 92vw' })}<figcaption class="mono small">Every tag is numbered at packing.</figcaption></figure>
</div><dl class="credits">${CREDITS.map(([r, n]) => `<div><dt class="mono">${esc(r)}</dt><dd>${esc(n)}</dd></div>`).join('')}</dl><p class="small muted credits__more">Four people, one screen, one press, all inside city limits.</p></div>
</section>
<section class="wrap about__ship" id="shipping" aria-labelledby="sh-h"><h2 id="sh-h" class="h-md">Shipping &amp; returns</h2><dl class="facts">${SHIP.map(([k, v]) => `<div><dt class="mono">${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl></section>` });

pages.push({ file: 'notify.html', title: 'Raffle & notify, Drop 07 — Signal Loss', desc: 'Get one text at 11:55 ET on drop day, or enter the raffle for the last XXL Dead Air hoodies.', bodyClass: 'page-notify', body: `
<section class="wrap nt" aria-labelledby="nt-h"><p class="mono label">Drop 07 / ${drop.startsAtLabel}</p><h1 id="nt-h" class="h-xl">Get the text</h1>
<div class="nt__grid"><div>${notifyForm('pg', { full: true })}
<div class="nt__msg"><p class="mono label">The whole message</p><ol class="log"><li><span class="log__t mono">11:55 ET</span><p class="mono nt__sms">SIGNAL LOSS: Drop ${drop.number} “${esc(drop.title)}” is on air in 5 min. ${drop.units} numbered units, limit ${cat.shop.perCustomerLimit}. signalloss.example/${drop.number} Reply STOP to leave.</p></li></ol><p class="small muted">One a drop. No sale texts, no “we miss you”. Reply STOP and it stops.</p></div></div>
<div class="nt__raffle"><h2 class="h-md">The XXL raffle</h2><p>We cut 8 XXL Dead Air hoodies. Instead of letting the fastest browser win them, they go by raffle to people on the list (text or email) who wear an XXL. Entries close Thu Dec 10, 6:00 PM ET; winners get a private checkout link that holds for 24 hours.</p>
<form class="raffle" data-raffle novalidate><p class="small"><span class="red">*</span> marks required fields.</p>
<label for="rf-name">Name <span class="red" aria-hidden="true">*</span><span class="sr-only">(required)</span></label><input id="rf-name" name="name" autocomplete="name" required>
<label for="rf-email">Email <span class="red" aria-hidden="true">*</span><span class="sr-only">(required)</span></label><input id="rf-email" name="email" type="email" autocomplete="email" required>
<label for="rf-zip">ZIP code <span class="muted small">(optional, helps us spot bots)</span></label><input id="rf-zip" name="zip" inputmode="numeric" autocomplete="postal-code">
<button class="btn btn--red" type="submit">Enter the raffle</button><p class="mono small" aria-live="polite" data-raffle-msg></p></form></div></div></section>` });

pages.push({ file: 'cart.html', title: 'Your bag — Signal Loss', desc: 'Your bag.', bodyClass: 'page-cart', body: `<section class="wrap cartpage" aria-labelledby="cp-h"><h1 id="cp-h" class="h-xl">Your bag</h1><div data-cart-body data-cart-page></div></section>` });

pages.push({ file: '404.html', title: 'Dead air (404) — Signal Loss', desc: 'This page went off air.', bodyClass: 'page-404', body: `
<section class="wrap nf" aria-labelledby="nf-h">${smpteBar('nf__bars')}<p class="mono label red">Error 404 · No carrier</p><h1 id="nf-h" class="h-xl">Dead air.</h1><p class="coll__lede">Whatever was broadcasting at this address signed off. It might have been a sold-out piece; those leave the store for good.</p><p class="nf__links"><a class="btn btn--red" href="${B}">Back to Drop 07</a> <a class="link-arrow" href="${B}archive.html">Browse the archive ${ARROW}</a></p></section>` });

for (const pg of pages) {
  const out = path.join(SF, pg.file);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, layout(pg));
}

// Storefront-API-shaped product feed used by the client for cart + search
const feed = { data: { collection: { handle: drop.handle, title: `Drop ${drop.number} / ${drop.title}`, products: { edges: products.map((p) => ({ node: { handle: p.handle, title: p.title, productType: p.productType, priceRange: p.priceRange, featuredImage: { url: `${B}img/${p.handle}-front-480.webp`, altText: p.title }, variants: { edges: p.sizes.map((s) => ({ node: { id: `gid://shopify/ProductVariant/${p.sku}-${s.replace(' ', '')}`, title: s, availableForSale: !p.soldOut.includes(s), selectedOptions: [{ name: 'Size', value: s }], price: p.priceRange.minVariantPrice } })) } } })) } } } };
fs.mkdirSync(path.join(SF, 'public'), { recursive: true });
fs.writeFileSync(path.join(SF, 'public/products.json'), JSON.stringify(feed));
const CFGP = Object.fromEntries([...products.map((p) => [p.handle, { title: p.title, price: priceOf(p.handle), img: `${B}img/${p.handle}-front-480.webp`, url: `${B}products/${p.handle}.html`, sku: p.sku, drop: true, variants: p.sizes.map((s) => ({ id: null, title: s, price: priceOf(p.handle), available: !p.soldOut.includes(s) })) }]), ...(cat.addons || []).map((a) => [a.handle, { title: a.title, price: a.price, img: `${B}img/${a.handle}-front-480.webp`, url: null, sku: a.sku, drop: false, variants: a.variants.map(([t, pr]) => ({ id: null, title: t, price: pr, available: true })) }])]);
const CFG = { drop: { start: drop.startsAt, end: drop.endsAt, label: drop.startsAtLabel, endLabel: drop.endsAtLabel, number: drop.number }, next: cat.nextDrop, tiers: cat.rewards.tiers, shipFlat: cat.rewards.shipFlat, gift: cat.rewards.tiers.find((t) => t.gift)?.gift, postAdd: cat.postAdd, pairs: cat.pairs, downsell: cat.downsell, gap: (cat.addons || []).map((a) => a.handle), bundles: Object.values(Object.fromEntries(Object.values(cat.bundles).map((b) => [b.items.join(), b]))), limit: cat.shop.perCustomerLimit, lowStock: cat.lowStock, ship: cat.shipping, exit: { on: true } };
fs.writeFileSync(path.join(SF, 'src/js/catalog.js'), `// generated by tools/pages.mjs (on Shopify, #sl-config from snippets/sl-config.liquid overrides this)\nexport const DROP = ${JSON.stringify({ start: drop.startsAt, label: drop.startsAtLabel, units: drop.units })};\nexport const PRODUCTS = ${JSON.stringify(CFGP)};\nexport const CFG = ${JSON.stringify(CFG)};\nexport const BASE = ${JSON.stringify(B)};\n`);
console.log('pages:', pages.map((p) => p.file).join(' '));
