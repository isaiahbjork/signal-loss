// Drop state: "pre" until the drop start, then "live". A preview override (session only, clearly labelled)
// lets a visitor preview either state or watch the countdown flip in 10 seconds.
const KEY = 'sl-demo';
const ANCHOR = 'sl-anchor';
const listeners = new Set();
let current = null;

export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

let urlRead = false;
function readDemo() {
  const q = new URLSearchParams(urlRead ? '' : location.search);
  urlRead = true;
  if (q.has('state')) {
    const v = q.get('state');
    if (v === 'live' || v === 'pre') writeDemo({ mode: v });
  }
  if (q.has('t')) writeDemo({ mode: 'flip', flipAt: Date.now() + Number(q.get('t')) * 1000 });
  const editor = document.body.dataset.preview; // Shopify theme editor preview setting
  if (editor === 'pre' || editor === 'live') return { mode: editor };
  try { return JSON.parse(sessionStorage.getItem(KEY)) || null; } catch { return null; }
}
export function writeDemo(d) {
  try {
    if (!d) { sessionStorage.removeItem(KEY); sessionStorage.removeItem(ANCHOR); return; }
    let prev = null; try { prev = JSON.parse(sessionStorage.getItem(KEY)); } catch { /* none */ }
    sessionStorage.setItem(KEY, JSON.stringify(d));
    if (d.mode === 'live' && (prev?.mode !== 'live' || !sessionStorage.getItem(ANCHOR))) sessionStorage.setItem(ANCHOR, String(Date.now()));
    if (d.mode === 'flip') sessionStorage.setItem(ANCHOR, String(d.flipAt));
  } catch { /* private mode: state still works for this page view */ }
}

export function dropInfo(realStart) {
  const demo = readDemo();
  const now = Date.now();
  let start = realStart;
  let preview = false;
  let anchor = null;
  if (demo?.mode === 'flip') { start = demo.flipAt; preview = true; anchor = demo.flipAt; }
  let live = now >= start;
  if (demo?.mode === 'live') { live = true; preview = true; anchor = Number(sessionStorage.getItem(ANCHOR)) || now; }
  if (demo?.mode === 'pre') { live = false; preview = now >= realStart ? true : false; start = realStart > now ? realStart : now + 864e5; }
  return { live, start, preview, anchor, demo: demo?.mode || null, fresh: demo?.mode === 'flip' };
}

export function setState(s) {
  if (current === s) return;
  current = s;
  document.body.dataset.state = s;
  listeners.forEach((fn) => fn(s));
}
export const onState = (fn) => { listeners.add(fn); if (current) fn(current); };
export const getState = () => current;

// effective drop window for other modules (cart timer): start as the visitor experiences it, units left per handle
export const win = { start: 0, demo: null, units: null };
