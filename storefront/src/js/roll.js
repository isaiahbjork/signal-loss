// The drop repeats weekly on the static storefront, so nobody lands on a drop that ended days ago.
// Until the configured window closes nothing changes. After it, the drop, its close and the next drop all move
// forward by the same whole number of weeks (Friday 12:00 ET stays Friday 12:00 ET across daylight-saving changes)
// and every date label baked into the page is rewritten to match. On Shopify the theme settings own the dates
// (#sl-config), so this is a no-op there.
import { config } from './config.js';

const WEEK = 7 * 864e5;
const TZ = 'America/New_York';
const wall = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' });
const dayFmt = new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'short', month: 'short', day: 'numeric' });
const offset = (t) => { // ET wall clock minus UTC, in ms
  const p = Object.fromEntries(wall.formatToParts(t).map((x) => [x.type, x.value]));
  return Date.UTC(+p.year, p.month - 1, +p.day, +p.hour, +p.minute) - Math.floor(t / 6e4) * 6e4;
};
const shift = (t, k) => { const u = t + k * WEEK; return u + offset(t) - offset(u); };
const day = (t) => dayFmt.format(t).replace(',', ''); // "Fri Dec 11", the form every label uses
const iso = (t) => new Date(t).toISOString().replace('.000Z', 'Z');

let map = null;
let re = null;
export const relabel = (s) => (re ? s.replace(re, (m) => map.get(m)) : s);

export function rollDrop(now = Date.now()) {
  if (window.Shopify || document.getElementById('sl-config')) return 0;
  const c = config();
  const d = c.drop;
  const s0 = Date.parse(d.start), e0 = Date.parse(d.end);
  if (!(now >= e0)) return 0;
  let k = Math.max(1, Math.floor((now - e0) / WEEK));
  while (shift(e0, k) <= now) k++;

  map = new Map();
  for (let n = -1; n <= 2; n++) { const t = s0 + n * 864e5; map.set(day(t), day(shift(t, k))); } // raffle close (Thu) to close (Sun)
  const nx = Date.parse(c.next?.startsAt);
  if (nx) map.set(day(nx), day(shift(nx, k)));
  re = new RegExp([...map.keys()].join('|'), 'g');

  c.drop = { ...d, start: iso(shift(s0, k)), end: iso(shift(e0, k)), label: relabel(d.label), endLabel: relabel(d.endLabel || '') };
  if (nx) c.next = { ...c.next, startsAt: iso(shift(nx, k)), label: relabel(c.next.label) };
  document.body.dataset.dropStart = c.drop.start;
  document.querySelectorAll('[data-countdown][data-start]').forEach((n) => { n.dataset.start = c.drop.start; });
  document.title = relabel(document.title);
  const skip = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT']);
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (skip.has(n.parentNode.nodeName) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
  for (let n = w.nextNode(); n; n = w.nextNode()) { const v = relabel(n.nodeValue); if (v !== n.nodeValue) n.nodeValue = v; }
  return k;
}
