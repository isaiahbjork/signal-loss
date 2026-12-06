import { initDrop } from './drop.js';
import { initCart, addToBag, toast } from './cart.js';
import { initPdp, initGuides } from './pdp.js';
import { reducedMotion } from './state.js';
import { initUpsells, initExit } from './upsell.js';
import { initSignal, initTune } from './signal.js';
import { lockPage, unlockPage, openDialog, closeDialog } from './dialog.js';
import { rollDrop, relabel } from './roll.js';

rollDrop(); // static storefront: past the configured window, the drop and its labels move to the next week
initDrop();
initCart();
initGuides();
document.querySelectorAll('[data-pdp]').forEach((p) => { initPdp(p); initUpsells(p); });
initExit();
initTune();

// deferred pictures (home grid): fill in the sources about one screen before they scroll into view
const dio = 'IntersectionObserver' in window && new IntersectionObserver((es) => es.forEach((e) => {
  if (!e.isIntersecting) return;
  dio.unobserve(e.target);
  e.target.querySelectorAll('[data-srcset]').forEach((n) => { n.srcset = n.dataset.srcset; });
  e.target.querySelectorAll('[data-src]').forEach((n) => { n.src = n.dataset.src; });
}), { rootMargin: '100% 0px' });
const watchDeferred = () => document.querySelectorAll('picture[data-defer]').forEach((p) => (dio ? dio.observe(p) : p.querySelectorAll('[data-src]').forEach((n) => { n.src = n.dataset.src; })));
// after the page has loaded, so first paint only waits on what is actually on screen
document.readyState === 'complete' ? watchDeferred() : addEventListener('load', () => setTimeout(watchDeferred, 0), { once: true });

// broadcast shader on the hero photos: starts after load so the photo itself is the LCP
const sig = document.querySelector('[data-signal]');
if (sig) {
  // compiled on the first sign of a person (pointer, scroll, touch, key), never during the initial load
  const evs = ['pointermove', 'pointerdown', 'scroll', 'touchstart', 'keydown'];
  const start = () => { evs.forEach((e) => removeEventListener(e, start)); requestAnimationFrame(() => initSignal(sig)); };
  evs.forEach((e) => addEventListener(e, start, { once: true, passive: true }));
}

// the dial is the heaviest piece of JS; load it when it nears the viewport
const dial = document.querySelector('[data-dial]');
if (dial) {
  const io = new IntersectionObserver(([en]) => {
    if (!en.isIntersecting) return;
    io.disconnect();
    const go = () => import('./dial.js').then((m) => m.initDial(dial));
    // after load, so on the lookbook page (dial in view at once) the first frame paints without waiting on it
    document.readyState === 'complete' ? go() : addEventListener('load', () => setTimeout(go, 0), { once: true });
  }, { rootMargin: '400px' });
  io.observe(dial);
}

// archive strip: drag it sideways with a mouse (touch and trackpads scroll it natively);
// a drag never selects text, never drags an image out and never fires the click under the pointer
document.querySelectorAll('.archive-strip__row').forEach((row) => {
  let x0 = 0, s0 = 0, id = null, moved = false;
  row.addEventListener('dragstart', (e) => e.preventDefault());
  row.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse' || e.button !== 0) return; id = e.pointerId; x0 = e.clientX; s0 = row.scrollLeft; moved = false; });
  row.addEventListener('pointermove', (e) => {
    if (e.pointerId !== id) return;
    const dx = e.clientX - x0;
    if (!moved && Math.abs(dx) > 4) { moved = true; row.setPointerCapture(id); row.classList.add('is-drag'); }
    if (moved) row.scrollLeft = s0 - dx;
  });
  const end = (e) => { if (e.pointerId !== id) return; id = null; row.classList.remove('is-drag'); };
  row.addEventListener('pointerup', end);
  row.addEventListener('pointercancel', end);
  row.addEventListener('click', (e) => { if (moved) { e.preventDefault(); e.stopPropagation(); moved = false; } }, true);
});

// a card under the pointer (or a finger): fetch that product page's first photo now, so the cut to it lands on the picture
const warmed = new Set();
const warm = (e) => {
  const c = e.target.closest?.('[data-product-card]');
  if (!c || warmed.has(c)) return;
  warmed.add(c);
  const src = c.querySelector('.card__img source'); // the same files the product page asks for, at its sizes
  const set = src?.srcset || src?.dataset.srcset;
  if (!set) return;
  const l = document.createElement('link');
  l.rel = 'preload'; l.as = 'image'; if (src.type) l.type = src.type;
  l.imageSrcset = set; l.imageSizes = '(min-width: 900px) 55vw, 100vw';
  document.head.append(l);
};
document.addEventListener('pointerover', warm, { passive: true });
document.addEventListener('touchstart', warm, { passive: true });

// quick add from cards: the size goes in and the bag opens on it, the same as the product page
const openBag = () => document.querySelector('[data-cart-open]')?.click();
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-quick-add]');
  if (!b) return;
  const card = b.closest('[data-product-card]');
  addToBag(card.dataset.handle, b.dataset.size, 1, b.dataset.variantId, { source: 'main' }).then((ok) => {
    if (ok) { b.classList.add('is-added'); setTimeout(() => b.classList.remove('is-added'), 1200); openBag(); }
  });
});

// phones: "+ Add" opens a sheet of sizes instead of a wall of size buttons under every card
const sheet = document.querySelector('[data-size-sheet]');
if (sheet) {
  const box = sheet.querySelector('[data-sheet-sizes]');
  let from = null;
  document.addEventListener('click', (e) => {
    const o = e.target.closest('[data-sheet-open]');
    if (o) {
      from = o.closest('[data-product-card]');
      sheet.querySelector('[data-sheet-title]').textContent = from.dataset.title;
      sheet.querySelector('[data-sheet-price]').textContent = from.dataset.price;
      box.innerHTML = [...from.querySelectorAll('[data-quick-add]')].map((q) => `<button type="button" data-sheet-size="${q.dataset.size}" data-variant-id="${q.dataset.variantId || ''}" ${q.disabled ? 'disabled' : ''} aria-label="${q.getAttribute('aria-label')}">${q.dataset.size === 'One size' ? 'One size' : q.dataset.size}</button>`).join('');
      const out = [...from.querySelectorAll('[data-quick-add]:disabled')].map((q) => q.dataset.size);
      const note = sheet.querySelector('[data-sheet-note]');
      if (note) {
        const raffle = document.body.dataset.notifyUrl || document.querySelector('a[href$="notify.html"]')?.getAttribute('href') || 'notify.html'; // Shopify: Theme settings > Drop > notify page
        note.hidden = !out.length;
        note.innerHTML = out.length ? `${out.join(', ')} ${out.length > 1 ? 'go' : 'goes'} by raffle to the text list, never to a bot. <a href="${raffle}">Enter the raffle</a>.` : '';
      }
      openDialog(sheet, o);
      return;
    }
    if (e.target.closest('[data-sheet-close]')) { closeDialog(sheet); return; }
    const s = e.target.closest('[data-sheet-size]');
    if (s && from) {
      closeDialog(sheet, { refocus: false });
      addToBag(from.dataset.handle, s.dataset.sheetSize, 1, s.dataset.variantId || undefined, { source: 'main' }).then((ok) => ok && openBag());
    }
  });
}

// mobile menu
const mt = document.querySelector('[data-menu-toggle]');
const mn = document.getElementById('mobile-nav');
mt?.addEventListener('click', () => {
  const on = mt.getAttribute('aria-expanded') !== 'true';
  mt.setAttribute('aria-expanded', String(on));
  mt.textContent = on ? 'Close' : 'Menu';
  mn.hidden = !on;
  on ? lockPage() : unlockPage(); // the page behind the menu doesn't scroll
});
mn?.addEventListener('click', (e) => { if (e.target.closest('a') && mt.getAttribute('aria-expanded') === 'true') { mt.setAttribute('aria-expanded', 'false'); mt.textContent = 'Menu'; mn.hidden = true; unlockPage(); } });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && mt?.getAttribute('aria-expanded') === 'true') { mt.click(); mt.focus(); } });

// Shopify customer forms post and come back with ?customer_posted=true#<form id>: keep the message on that form only
const posted = /[?&]customer_posted=true/.test(location.search) ? location.hash.slice(1) : null;
if (posted !== null) document.querySelectorAll('[data-notify-shopify], [data-raffle-shopify]').forEach((f) => {
  const m = f.querySelector('[data-notify-msg], [data-raffle-msg]');
  if (f.id !== posted) { if (m) m.textContent = ''; return; }
  if (m && m.textContent.trim()) m.classList.add('is-ok');
});

// notify forms: the static build validates only; on Shopify a valid entry posts the real customer form (tagged drop-notify)
document.querySelectorAll('[data-notify], [data-notify-shopify]').forEach((f) => {
  const shopify = 'notifyShopify' in f.dataset;
  const input = f.querySelector('[data-notify-input]');
  const label = f.querySelector('[data-notify-label]');
  const msg = f.querySelector('[data-notify-msg]');
  f.querySelectorAll('[data-via]').forEach((r) => r.addEventListener('change', () => {
    const email = r.value === 'email' && r.checked;
    input.type = email ? 'email' : 'tel';
    input.inputMode = email ? 'email' : 'tel';
    input.autocomplete = email ? 'email' : 'tel';
    input.placeholder = email ? 'you@example.com' : '(313) 555-0107';
    label.textContent = email ? 'Email address (required)' : 'Mobile number (required)';
    if (shopify) input.name = email ? 'contact[email]' : 'contact[phone]';
    input.value = ''; msg.textContent = ''; input.removeAttribute('aria-invalid');
  }));
  f.addEventListener('submit', (e) => {
    const v = input.value.trim();
    const ok = input.type === 'email' ? /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v) : v.replace(/\D/g, '').length === 10 || (v.replace(/\D/g, '').length === 11 && v.replace(/\D/g, '')[0] === '1');
    input.setAttribute('aria-invalid', String(!ok));
    msg.className = `notify__msg mono ${ok ? 'is-ok' : 'is-err'}`;
    msg.textContent = ok
      ? relabel(`You're on the list. One ${input.type === 'email' ? 'email' : 'text'} at 11:55 ET, Fri Dec 11.`)
      : input.type === 'email' ? 'That email looks off. Check for a missing @ or dot.' : 'Enter a 10-digit US mobile number, like (313) 555-0107.';
    if (!ok) { e.preventDefault(); input.focus(); return; }
    if (shopify) { // send it: E.164 for phones, Shopify redirects back with the confirmation
      if (input.type === 'tel') input.value = `+1${v.replace(/\D/g, '').slice(-10)}`;
      msg.textContent = 'Sending…';
      return;
    }
    e.preventDefault();
    if (input.type === 'tel') { const d = v.replace(/\D/g, '').slice(-10); input.value = `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`; }
    const btn = f.querySelector('button[type="submit"]');
    btn.dataset.label ??= btn.textContent; btn.textContent = 'On the list ✓'; btn.classList.add('is-done');
    input.addEventListener('input', () => { btn.textContent = btn.dataset.label; btn.classList.remove('is-done'); }, { once: true });
  });
});

// raffle form: validates; on Shopify a valid entry posts the real customer form (tags raffle, raffle-xxl, drop-07, zip-NNNNN)
document.querySelectorAll('[data-raffle]').forEach((f) => f.addEventListener('submit', (e) => {
  const bad = [...f.querySelectorAll('[required]')].filter((i) => !i.value.trim() || (i.type === 'email' && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(i.value)));
  f.querySelectorAll('input:not([type="hidden"])').forEach((i) => i.setAttribute('aria-invalid', String(bad.includes(i))));
  const m = f.querySelector('[data-raffle-msg]');
  if (bad.length) {
    e.preventDefault();
    m.textContent = `Check ${bad.map((b) => f.querySelector(`label[for="${b.id}"]`).childNodes[0].textContent.trim().toLowerCase()).join(' and ')}.`;
    bad[0].focus();
    return;
  }
  if ('raffleShopify' in f.dataset) {
    const zip = f.querySelector('[data-raffle-zip]')?.value.replace(/\D/g, '').slice(0, 5);
    const tags = f.querySelector('[data-raffle-tags]');
    if (zip && tags && !/zip-/.test(tags.value)) tags.value += `,zip-${zip}`;
    m.textContent = 'Sending…';
    return;
  }
  e.preventDefault();
  m.textContent = relabel('Entered. Winners hear back Thu Dec 10 by 8:00 PM ET.');
}));

// collection filters: six pieces don't need a search box, just the types
const grid = document.querySelector('[data-coll-grid]');
if (grid) {
  const cards = [...grid.querySelectorAll('[data-product-card]')];
  const count = document.querySelector('[data-count]');
  document.querySelectorAll('[data-filter]').forEach((b) => b.addEventListener('click', () => {
    const f = b.dataset.filter;
    document.querySelectorAll('[data-filter]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    let n = 0;
    cards.forEach((c) => { const on = f === 'all' || c.dataset.type === f; c.hidden = !on; if (on) n++; });
    count.textContent = `${n} piece${n === 1 ? '' : 's'}`;
  }));
}

// manifesto types on (screen readers get the full text at once). The untyped rest is already laid out,
// just transparent, so the paragraph never changes height while it types.
const typeEl = document.querySelector('[data-typeon]');
if (typeEl && !reducedMotion()) {
  const full = typeEl.textContent;
  typeEl.innerHTML = `<span class="sr-only">${full}</span><span aria-hidden="true"><span data-typed></span><span data-ghost>${full}</span></span>`;
  const out = typeEl.querySelector('[data-typed]');
  const ghost = typeEl.querySelector('[data-ghost]');
  const io = new IntersectionObserver(([en]) => {
    if (!en.isIntersecting) return;
    io.disconnect();
    let i = 0;
    const per = Math.max(3, Math.ceil(full.length / 20)); // ~20 frames: the whole line is in within half a second
    const t = setInterval(() => {
      i = Math.min(full.length, i + per);
      out.textContent = full.slice(0, i); ghost.textContent = full.slice(i);
      if (i >= full.length) clearInterval(t);
    }, 16);
  }, { threshold: 0.15 });
  io.observe(typeEl);
}

// teaser: plays only while visible, never with reduced motion
const v = document.querySelector('[data-teaser]');
const vt = document.querySelector('[data-teaser-toggle]');
if (v) {
  const setBtn = () => { vt.textContent = v.paused ? 'Play' : 'Pause'; vt.setAttribute('aria-pressed', String(!v.paused)); };
  vt.addEventListener('click', () => { v.dataset.user = '1'; v.paused ? v.play() : v.pause(); });
  v.addEventListener('play', setBtn); v.addEventListener('pause', setBtn);
  if (!reducedMotion()) new IntersectionObserver(([en]) => {
    if (v.dataset.user) return;
    if (en.isIntersecting) { v.preload = 'auto'; v.play().catch(() => {}); } else v.pause();
  }, { threshold: 0.4 }).observe(v);
}
window.__slToast = toast;
