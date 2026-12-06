// Countdown that flips to LIVE, units-left bars that drain, the drop-state switch in the footer.
import { dropInfo, setState, writeDemo, reducedMotion, win } from './state.js';
import { makeNoise, loop } from './noise.js';
import { relabel } from './roll.js';

const pad = (n) => String(n).padStart(2, '0');

export function initDrop() {
  const body = document.body;
  const realStart = Date.parse(body.dataset.dropStart);
  let info = dropInfo(realStart);
  const cd = document.querySelector('[data-countdown]');
  const parts = cd ? Object.fromEntries([...cd.querySelectorAll('[data-cd]')].map((n) => [n.dataset.cd, n])) : {};
  const sr = cd?.querySelector('[data-cd-sr]');
  const bars = [...document.querySelectorAll('[data-units]')];
  const totals = [...document.querySelectorAll('[data-drop-left]')]; // the live count wherever the page shows it (hero, grid head, ticker)
  const announce = document.querySelector('[data-announce]');
  const noiseCv = document.querySelector('[data-noise]');
  const demoEl = document.querySelector('[data-demo]');

  const say = (v) => { if (announce) announce.textContent = v === 'live' ? 'Drop 07 is live. 300 numbered units, limit 2 per customer.' : v === 't10' ? 'Drop 07 opens in 10 seconds.' : relabel('Drop 07 opens Fri Dec 11, 12:00 ET. Limit 2 per customer.'); };
  if (info.preview) say(info.live ? 'live' : 'pre');

  // units-left model: exponential sell-through, the same for everyone at the same moment (no reset on reload)
  function left(el, now) {
    if ('liveInventory' in el.dataset) return { l: +el.dataset.left, tot: +el.dataset.total || 1, e: 0 }; // Shopify: real inventory
    const tot = +el.dataset.total, tau = +el.dataset.tau;
    let e;
    if (info.demo === 'live') e = -tau * Math.log(+el.dataset.previewLeft / tot) + (now - info.anchor) / 6000; // preview: slowed so the count reads, not races
    else e = (now - info.start) / 1000;
    const l = Math.floor(tot * Math.exp(-Math.max(0, e) / tau) - 0.35);
    return { l: Math.max(0, l), tot, e };
  }
  function soldIn(el) { // seconds after start when stock hit zero
    const tot = +el.dataset.total, tau = +el.dataset.tau;
    const s = tau * Math.log(tot / 0.65);
    const sh = info.demo === 'live' ? s + tau * Math.log(+el.dataset.previewLeft / tot) : s;
    return `${Math.floor(sh / 60)}:${pad(Math.floor(sh % 60))}`;
  }

  let lastUnits = '';
  function tickUnits(now) {
    let sum = 0;
    const map = {};
    bars.forEach((el) => {
      const { l, tot } = left(el, now);
      sum += l; map[el.dataset.handle] = l;
      el.querySelector('.units__fill').style.setProperty('--left', (l / tot).toFixed(4));
      el.querySelector('[data-units-label]').textContent = `${l} / ${tot}`;
      const st = el.querySelector('[data-units-state]');
      el.classList.toggle('is-low', l / tot < 0.2);
      st.textContent = l === 0 ? `sold out in ${soldIn(el)}` : 'left';
      el.closest('[data-product-card]')?.classList.toggle('is-sold', l === 0);
      el.closest('[data-pdp]')?.classList.toggle('is-sold', l === 0);
      if (l === 0) document.querySelectorAll(`[data-pdp][data-handle="${el.dataset.handle}"] [data-atc]`).forEach((b) => { b.disabled = true; b.textContent = 'Sold out'; });
    });
    const sig = JSON.stringify(map);
    if (sig !== lastUnits) { lastUnits = sig; win.units = map; document.dispatchEvent(new CustomEvent('sl:units', { detail: map })); }
    if (totals.length) {
      const seen = new Set(); let s = 0;
      bars.forEach((el) => { if (!seen.has(el.dataset.handle)) { seen.add(el.dataset.handle); s += left(el, now).l; } });
      totals.forEach((t) => (t.textContent = String(s).padStart(3, '0')));
    }
  }
  function preUnits() {
    bars.forEach((el) => {
      const tot = +el.dataset.total;
      el.querySelector('.units__fill').style.setProperty('--left', 1);
      el.querySelector('[data-units-label]').textContent = `${String(tot).padStart(3, '0')} made`;
      el.querySelector('[data-units-state]').textContent = '';
      el.classList.remove('is-low');
    });
  }

  // Shopify theme: re-read real inventory every 30 s while live via the Section Rendering API
  const refreshables = [...document.querySelectorAll('[data-units-refresh][data-section-id]')];
  if (refreshables.length && window.Shopify) setInterval(async () => {
    if (document.body.dataset.state !== 'live' || document.hidden) return;
    for (const sec of refreshables) {
      const html = await fetch(`${location.pathname}?section_id=${sec.dataset.sectionId}`).then((r) => r.text()).catch(() => '');
      const doc = new DOMParser().parseFromString(html, 'text/html');
      doc.querySelectorAll('[data-units]').forEach((n) => {
        const cur = sec.querySelector(`[data-units][data-handle="${n.dataset.handle}"]`);
        if (cur) cur.dataset.left = n.dataset.left;
      });
    }
  }, 30000);

  let lastS = -1;
  function tick() {
    const now = Date.now();
    info = dropInfo(realStart);
    win.start = info.demo === 'live' ? info.anchor : info.start; win.demo = info.demo;
    if (!info.live && now < info.start) {
      setState('pre');
      const diff = Math.max(0, info.start - now);
      const s = Math.floor(diff / 1000);
      if (s !== lastS && cd) {
        lastS = s;
        // one fixed-width box per digit (the display face has no tabular figures), so the group never shifts
        const put = (el, v) => { if (el._v === v) return; el._v = v; el.innerHTML = v.split('').map((c) => `<i>${c}</i>`).join(''); };
        put(parts.d, pad(Math.floor(s / 86400)));
        put(parts.h, pad(Math.floor((s % 86400) / 3600)));
        put(parts.m, pad(Math.floor((s % 3600) / 60)));
        put(parts.s, pad(s % 60));
        if (sr && s % 60 === 0) sr.textContent = `Drop 07 opens in ${Math.floor(s / 86400)} days ${Math.floor((s % 86400) / 3600)} hours ${Math.floor((s % 3600) / 60)} minutes.`;
      }
      preUnits();
    } else {
      if (document.body.dataset.state === 'pre' && cd) flash();
      setState('live');
      tickUnits(now);
    }
    syncDemo();
  }
  function flash() { // a burst of static when the countdown hits zero
    if (reducedMotion() || !noiseCv) return;
    noiseCv.style.transition = 'opacity .5s'; noiseCv.style.opacity = '.85';
    setTimeout(() => { noiseCv.style.opacity = ''; }, 700);
  }
  tick();
  setInterval(tick, 250);

  // hero static
  if (noiseCv && !reducedMotion()) {
    const draw = makeNoise(noiseCv);
    let stop = null;
    const start = () => { if (!stop) stop = loop(() => draw(Math.random() < 0.08), 12); };
    const halt = () => { stop?.(); stop = null; };
    // start after load so the static never competes with first paint
    const arm = () => setTimeout(() => new IntersectionObserver(([en]) => (en.isIntersecting && !document.hidden ? start() : halt())).observe(noiseCv), 1800);
    if (document.readyState === 'complete') arm(); else addEventListener('load', arm, { once: true });
    document.addEventListener('visibilitychange', () => (document.hidden ? halt() : start()));
    draw();
  }

  // drop-state switch (docked in the footer)
  function syncDemo() {
    demoEl?.querySelectorAll('[data-demo-state]').forEach((b) => {
      const v = b.dataset.demoState;
      b.setAttribute('aria-pressed', String((v === 'live' && info.demo === 'live') || (v === 'pre' && info.demo === 'pre') || (v === 't10' && info.demo === 'flip')));
    });
  }
  demoEl?.addEventListener('click', (e) => {
    const b = e.target.closest('[data-demo-state]');
    if (!b) return;
    const v = b.dataset.demoState;
    writeDemo(v === 't10' ? { mode: 'flip', flipAt: Date.now() + 10000 } : { mode: v });
    lastS = -1;
    info = dropInfo(realStart);
    say(v);
    tick();
  });
}
