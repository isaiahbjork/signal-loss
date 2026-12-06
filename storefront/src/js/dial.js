// Lookbook "frequency" carousel: dragging the picture or the dial tunes 88–108 FM.
// Between stations the frame drifts and static rises; on release it snaps to the nearest station.
import { makeNoise, loop } from './noise.js';
import { reducedMotion } from './state.js';

export function initDial(root) {
  const f0 = +root.dataset.f0, f1 = +root.dataset.f1;
  const stage = root.querySelector('[data-dial-stage]');
  const track = root.querySelector('[data-dial-track]');
  const frames = [...root.querySelectorAll('[data-station]')];
  const freqs = frames.map((f) => +f.dataset.station);
  const scale = root.querySelector('[data-dial-scale]');
  const strip = root.querySelector('[data-dial-strip]');
  const fEl = root.querySelector('[data-dial-freq]');
  const placeEl = root.querySelector('[data-dial-place]');
  const sig = [...root.querySelectorAll('[data-dial-sig] i')];
  const cv = root.querySelector('[data-noise-dial]');
  const draw = makeNoise(cv);
  // the strip's width is set in CSS (narrower on phones, so the next station is always in sight)
  let STRIP = strip.offsetWidth || 1800;
  addEventListener('resize', () => { STRIP = strip.offsetWidth || STRIP; render(); });
  const RM = reducedMotion();
  let freq = freqs[0];
  let station = 0;
  let noise = 0, stopNoise = null, anim = 0;

  // frequency <-> continuous frame index (piecewise linear between stations)
  const idxOf = (f) => {
    if (f <= freqs[0]) return (f - freqs[0]) / 4;
    for (let i = 0; i < freqs.length - 1; i++) if (f <= freqs[i + 1]) return i + (f - freqs[i]) / (freqs[i + 1] - freqs[i]);
    return freqs.length - 1 + (f - freqs.at(-1)) / 4;
  };
  const freqOf = (x) => {
    if (x <= 0) return freqs[0] + x * 4;
    if (x >= freqs.length - 1) return freqs.at(-1) + (x - freqs.length + 1) * 4;
    const i = Math.floor(x);
    return freqs[i] + (x - i) * (freqs[i + 1] - freqs[i]);
  };
  const clampF = (f) => Math.min(f1 - 0.6, Math.max(f0 + 0.6, f));
  const nearest = (f) => freqs.reduce((b, v, i) => (Math.abs(v - f) < Math.abs(freqs[b] - f) ? i : b), 0);

  function render() {
    const x = idxOf(freq);
    track.style.transform = `translate3d(${(-x * 100).toFixed(3)}%,0,0)`;
    strip.style.transform = `translateX(${(-((freq - f0) / (f1 - f0)) * STRIP).toFixed(1)}px)`;
    fEl.textContent = freq.toFixed(1);
    const n = nearest(freq);
    const d = Math.abs(freqs[n] - freq);
    noise = RM ? 0 : Math.min(1, d / 0.9);
    cv.style.opacity = (noise * 0.75).toFixed(3);
    const bars = Math.round((1 - Math.min(1, d / 1.6)) * 5);
    sig.forEach((s, i) => s.classList.toggle('on', i < bars));
    if (n !== station) setStation(n, false);
    const lost = d > 0.3;
    if (lost !== placeEl._lost) { placeEl._lost = lost; placeEl.textContent = lost ? 'Searching…' : placeEl._text; root.classList.toggle('is-searching', lost); }
    if (noise > 0.02 && !stopNoise) stopNoise = loop(() => draw(Math.random() < 0.3), 24);
    if (noise <= 0.02 && stopNoise) { stopNoise(); stopNoise = null; }
  }
  function setStation(n, announce = true) {
    station = n;
    const f = frames[n];
    placeEl._text = f.getAttribute('aria-label').replace(/^\d+ of \d+: /, '') + ' · ' + f.querySelector('img').alt.split(', ').pop();
    if (!placeEl._lost) placeEl.textContent = placeEl._text;
    frames.forEach((fr, i) => {
      fr.setAttribute('aria-hidden', String(i !== n));
      fr.querySelectorAll('.hotspot').forEach((h) => (h.tabIndex = i === n ? 0 : -1));
    });
    scale.setAttribute('aria-valuenow', freqs[n]);
    scale.setAttribute('aria-valuetext', `${freqs[n]} FM, ${placeEl._text}`);
  }
  function tuneTo(target, dur = 520) {
    cancelAnimationFrame(anim);
    if (RM) { freq = target; render(); return; }
    const from = freq, t0 = performance.now();
    const step = (t) => {
      const k = Math.min(1, (t - t0) / dur);
      const e = 1 - Math.pow(1 - k, 3);
      // overshoot past dead air between stations: wobble a little while tuning
      freq = from + (target - from) * e + (k < 1 ? Math.sin(k * Math.PI * 3) * 0.06 * (1 - k) : 0);
      render();
      if (k < 1) anim = requestAnimationFrame(step);
    };
    anim = requestAnimationFrame(step);
  }
  const go = (n) => tuneTo(freqs[Math.max(0, Math.min(freqs.length - 1, n))], Math.min(1100, 380 + Math.abs(freqs[Math.max(0, Math.min(freqs.length - 1, n))] - freq) * 45));

  // dragging: the picture moves one frame per stage width; the dial moves at its own scale
  function drag(el, pxToFreq) {
    let sx = 0, sf = 0, id = null, moved = false, s0 = 0, t0 = 0, lx = 0;
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target.closest('.hotspot')) return;
      id = e.pointerId; sx = lx = e.clientX; sf = freq; moved = false; s0 = station; t0 = performance.now();
      cancelAnimationFrame(anim);
      el.setPointerCapture(id);
      stage.classList.add('is-drag');
    });
    el.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) return;
      const dx = e.clientX - sx; lx = e.clientX;
      if (Math.abs(dx) > 3) moved = true;
      freq = clampF(pxToFreq(dx, sf));
      render();
    });
    const end = (e) => {
      if (e.pointerId !== id) return;
      id = null; stage.classList.remove('is-drag');
      const dx = lx - sx, fast = Math.abs(dx) / Math.max(1, performance.now() - t0) > 0.5;
      const n = nearest(freq);
      if (n === s0 && (Math.abs(dx) > el.clientWidth * (el === stage ? 0.12 : 0.03) || (fast && Math.abs(dx) > 30))) go(s0 - Math.sign(dx));
      else go(n);
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('click', (e) => { if (moved) { e.preventDefault(); e.stopPropagation(); } }, true);
  }
  drag(stage, (dx, sf) => freqOf(idxOf(sf) - dx / stage.clientWidth));
  if (matchMedia('(hover: none)').matches) stage.addEventListener('click', (e) => {
    const h = e.target.closest('.hotspot');
    if (!h || h.classList.contains('is-open')) return;
    e.preventDefault();
    stage.querySelectorAll('.hotspot.is-open').forEach((x) => x.classList.remove('is-open'));
    h.classList.add('is-open');
  });
  drag(scale, (dx, sf) => sf - (dx / STRIP) * (f1 - f0));

  scale.addEventListener('keydown', (e) => {
    const k = e.key;
    if (k === 'ArrowRight' || k === 'ArrowUp' || k === 'PageUp') { e.preventDefault(); go(station + 1); }
    if (k === 'ArrowLeft' || k === 'ArrowDown' || k === 'PageDown') { e.preventDefault(); go(station - 1); }
    if (k === 'Home') { e.preventDefault(); go(0); }
    if (k === 'End') { e.preventDefault(); go(freqs.length - 1); }
  });
  root.querySelector('[data-dial-prev]').addEventListener('click', () => go(station - 1));
  root.querySelector('[data-dial-next]').addEventListener('click', () => go(station + 1));
  stage.addEventListener('wheel', (e) => {
    if (Math.abs(e.deltaX) < Math.abs(e.deltaY) * 1.2) return; // vertical scroll stays page scroll
    e.preventDefault();
    cancelAnimationFrame(anim);
    freq = clampF(freqOf(idxOf(freq) + e.deltaX / stage.clientWidth));
    render();
    clearTimeout(stage._w); stage._w = setTimeout(() => go(nearest(freq)), 160);
  }, { passive: false });

  const lv = root.querySelector('[data-dial-listview]');
  const list = root.querySelector('[data-dial-list]');
  lv.addEventListener('click', () => {
    const on = lv.getAttribute('aria-pressed') !== 'true';
    lv.setAttribute('aria-pressed', String(on));
    root.classList.toggle('is-list', on);
    list.hidden = !on;
    lv.textContent = on ? 'Dial view' : 'List view';
  });

  // a link like lookbook.html#f96.3 (the map on The 313, the contact sheet) opens tuned to that station
  const fromHash = () => { const m = location.hash.match(/^#f(\d+(?:\.\d)?)$/); return m ? freqs.findIndex((f) => Math.abs(f - +m[1]) < 0.05) : -1; };
  const start = fromHash();
  addEventListener('hashchange', () => { const n = fromHash(); if (n >= 0) { go(n); stage.scrollIntoView({ block: 'center' }); } });

  // a small "tune-in" on first view so the mechanic explains itself
  // (not on the lookbook page itself: the dial is the first thing there, so it opens already tuned)
  let intro = start >= 0 || root.classList.contains('dial--full');
  if (!RM) new IntersectionObserver(([en], o) => {
    if (en.isIntersecting && !intro) { intro = true; o.disconnect(); freq = freqs[0] - 0.5; render(); setTimeout(() => go(0, 420), 60); }
  }, { threshold: 0.5 }).observe(stage);
  document.addEventListener('visibilitychange', () => { if (document.hidden && stopNoise) { stopNoise(); stopNoise = null; } });

  if (start >= 0) freq = freqs[start];
  // the other stations' photos wait for the page to load (main.js starts the dial after load), then all come in
  frames.forEach((f) => { f.querySelectorAll('[data-srcset]').forEach((n) => { n.srcset = n.dataset.srcset; }); f.querySelectorAll('[data-src]').forEach((n) => { n.src = n.dataset.src; }); });
  setStation(Math.max(0, start));
  render();
}
