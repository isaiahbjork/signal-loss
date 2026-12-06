// Product page: gallery, size + quantity, add to bag, sticky ATC, size-guide drawer, delivery date.
import { addToBag } from './cart.js';
import { openDialog, closeDialog } from './dialog.js';
import { shipping } from './time.js';
import { onState } from './state.js';

export function initPdp(root) {
  const handle = root.dataset.handle;
  const limit = +root.dataset.limit;
  // gallery
  const slides = [...root.querySelectorAll('[data-slide]')];
  const thumbs = [...root.querySelectorAll('[data-thumb]')];
  const show = (i) => {
    slides.forEach((s, k) => (s.hidden = k !== i));
    thumbs.forEach((t, k) => t.setAttribute('aria-pressed', String(k === i)));
  };
  thumbs.forEach((t, i) => {
    t.addEventListener('click', () => show(i));
    t.addEventListener('keydown', (e) => {
      const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
      if (!d) return;
      e.preventDefault();
      const n = (i + d + thumbs.length) % thumbs.length;
      thumbs[n].focus(); show(n);
    });
  });

  // quantity stepper (limit 2)
  const qty = root.querySelector('[data-qty]');
  const clamp = () => { qty.value = Math.max(1, Math.min(limit, parseInt(qty.value, 10) || 1)); root.querySelectorAll('[data-step]').forEach((b) => (b.disabled = (b.dataset.step === '-1' && +qty.value <= 1) || (b.dataset.step === '1' && +qty.value >= limit))); };
  const unit = +root.dataset.price;
  const atcPrice = root.querySelector('[data-atc] .mono');
  const total = () => { if (atcPrice && unit) { const t = unit * (+qty.value || 1); atcPrice.textContent = `$${Number.isInteger(t) ? t : t.toFixed(2)}`; } };
  root.querySelectorAll('[data-step]').forEach((b) => b.addEventListener('click', () => { qty.value = +qty.value + +b.dataset.step; clamp(); total(); }));
  qty.addEventListener('input', total);
  qty.addEventListener('change', () => { clamp(); total(); });
  clamp();

  // add to bag
  const form = root.querySelector('[data-buy]');
  const err = root.querySelector('[data-size-err]');
  form.addEventListener('change', (e) => { if (e.target.name === 'size' || e.target.name === 'id') err.textContent = ''; });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const size = form.querySelector('input[name="size"]:checked, input[name="id"]:checked');
    if (!size) {
      err.textContent = 'Pick a size first. Not sure? The size guide has flat measurements.';
      form.querySelector('input[name="size"]:not(:disabled), input[name="id"]:not(:disabled)')?.focus();
      return;
    }
    const label = size.dataset.variantId ? size.nextElementSibling.textContent.trim() : size.value;
    const ok = await addToBag(handle, label, +qty.value, size.dataset.variantId);
    if (ok) document.querySelector('[data-cart-open]')?.click();
  });

  // sticky ATC once the buy row scrolls away
  const sticky = document.querySelector('[data-sticky-atc]');
  const row = root.querySelector('.buy__row');
  if (sticky && row) {
    new IntersectionObserver(([en]) => {
      const on = !en.isIntersecting && en.boundingClientRect.top < 0;
      sticky.classList.toggle('is-on', on);
      sticky.setAttribute('aria-hidden', String(!on));
      sticky.querySelectorAll('a, button').forEach((b) => (b.tabIndex = on ? 0 : -1));
    }).observe(row);
    sticky.querySelector('[data-sticky-go]')?.addEventListener('click', () => {
      root.querySelector('.sizes').scrollIntoView({ behavior: 'smooth', block: 'center' });
      setTimeout(() => form.querySelector('input[name="size"]:not(:disabled), input[name="id"]:not(:disabled)')?.focus({ preventScroll: true }), 400);
    });
  }

  // size guide drawer
  const guide = document.querySelector('[data-guide]');
  root.querySelector('[data-guide-open]')?.addEventListener('click', (e) => openDialog(guide, e.currentTarget));
  guide?.addEventListener('click', (e) => { if (e.target.closest('[data-guide-close]')) closeDialog(guide); });

  // delivery date
  const dEl = root.querySelector('[data-delivery]');
  const cEl = root.querySelector('[data-cutoff]');
  const upd = (state) => {
    const pre = state === 'pre';
    const start = Date.parse(document.body.dataset.dropStart);
    const s = shipping(pre ? new Date() : new Date(Math.max(Date.now(), start)), pre ? start : 0); // a live preview before the real date still ships after the drop
    dEl.innerHTML = pre
      ? `Ships <b>${s.shipLabel}</b> from Detroit · arrives by <b>${s.ground}</b> · free over $100`
      : `Arrives by <b>${s.ground}</b> · free over $100 · UPS 2nd Day by <b>${s.express}</b>`;
    cEl.textContent = !pre && s.cutoff ? `· order in ${s.cutoff} and it leaves today` : pre ? '' : `· next dispatch ${s.shipLabel}`;
  };
  onState(upd);
  setInterval(() => upd(document.body.dataset.state), 60000);

  // the buy column stays in view; when it's taller than the screen it scrolls first, then holds at its bottom edge
  const col = root.querySelector('[data-buy-col]');
  if (col && 'ResizeObserver' in window) {
    const fit = () => col.style.setProperty('--buy-top', `${Math.min(88, Math.round(innerHeight - col.offsetHeight - 24))}px`);
    new ResizeObserver(fit).observe(col);
    addEventListener('resize', fit);
  }
}

export function initGuides() {
  document.querySelectorAll('[data-guide-body]').forEach((g) => {
    g.querySelectorAll('[data-unit]').forEach((b) => b.addEventListener('click', () => {
      const cm = b.dataset.unit === 'cm';
      g.querySelectorAll('[data-unit]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      g.querySelectorAll('td[data-in]').forEach((td) => (td.textContent = cm ? (Math.round(+td.dataset.in * 2.54 * 2) / 2).toString() : td.dataset.in));
    }));
  });
}
