// Product-page upsells (complete the fit, bundle, price fallback), real low-stock lines, recently viewed,
// and the once-per-session exit-intent offer. Markup comes from tools/pages.mjs or theme/sections/product-upsells.liquid.
import { addToBag, inBag, toast, say } from './cart.js';
import { config, product } from './config.js';
import { openDialog, closeDialog } from './dialog.js';
import { shipping } from './time.js';
import { onState, win } from './state.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]));
const openBag = () => document.querySelector('[data-cart-open]')?.click();

export function initUpsells(pdp) {
  const ups = document.querySelector('[data-ups]');
  // pairs: one tap, size follows the main pick when that size exists (delegated, so fetched rows work too)
  ups?.addEventListener('submit', async (e) => {
    const f = e.target.closest('[data-pair]'); if (!f) return;
    e.preventDefault();
    const sel = f.querySelector('select[name="size"], input[type="hidden"][name="size"]');
    const opt = sel.tagName === 'SELECT' ? sel.selectedOptions[0] : sel;
    const ok = await addToBag(f.dataset.handle, opt.value, 1, opt.dataset.variantId, { source: 'pair', title: f.dataset.title });
    if (ok) { const b = f.querySelector('button[type="submit"]'); b.textContent = 'Added'; b.classList.add('is-added'); setTimeout(() => { b.textContent = 'Add'; b.classList.remove('is-added'); }, 1800); }
  });
  // Shopify fallback: complementary recommendations rendered by the same section
  const recs = ups?.querySelector('[data-recs-url]');
  if (recs) fetch(recs.dataset.recsUrl).then((r) => r.text()).then((h) => {
    const got = new DOMParser().parseFromString(h, 'text/html').querySelector('[data-recs-done]');
    if (got && got.children.length) recs.innerHTML = got.innerHTML; else recs.closest('.ups__pairs').hidden = true;
  }).catch(() => {});
  pdp.querySelector('[data-buy]')?.addEventListener('change', (e) => {
    if (e.target.name !== 'size' && e.target.name !== 'id') return;
    const v = e.target.dataset.size || (e.target.dataset.variantId ? e.target.nextElementSibling.textContent.trim() : e.target.value);
    ups?.querySelectorAll('select[data-follow]').forEach((s) => { const o = [...s.options].find((x) => x.value === v || x.textContent.trim().startsWith(v)); if (o && !o.disabled) s.value = o.value; });
  });
  // bundle: add all three, each line through the limit check; report what made it in
  ups?.querySelector('[data-bundle]')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.currentTarget; const msg = f.querySelector('[data-bundle-msg]');
    const rows = [...f.querySelectorAll('[data-bundle-item]')];
    let n = 0, had = [];
    for (const r of rows) {
      if (await inBag(r.dataset.bundleItem)) { had.push(r.querySelector('p').textContent); n++; continue; }
      const s = r.querySelector('select, input[type="hidden"]');
      const opt = s.tagName === 'SELECT' ? s.selectedOptions[0] : s;
      if (await addToBag(r.dataset.bundleItem, opt.value, 1, opt.dataset.variantId, { source: 'bundle', title: r.querySelector('p').textContent })) n++;
    }
    msg.textContent = n === rows.length ? `${had.length ? `${had.join(' and ')} ${had.length > 1 ? 'were' : 'was'} already in your bag, so we added the rest. ` : ''}The set price shows in the bag.` : `${n} of ${rows.length} in your bag. The limit of 2 stopped the rest.`;
    toast(msg.textContent);
    if (n) openBag();
  });
  // fallback link to an add-on with no product page
  pdp.querySelector('[data-fallback-add]')?.addEventListener('click', async (e) => {
    const h = e.currentTarget.dataset.fallbackAdd; const p = product(h);
    if (p && await addToBag(h, p.variants[0].title, 1, p.variants[0].id, { source: 'fallback' })) openBag();
  });

  // real scarcity: theme = variant.inventory_quantity (data-stock); static storefront = the units-left model split by size
  const low = pdp.querySelector('[data-low]');
  const T = config().lowStock || 6;
  const showLow = () => {
    if (!low) return;
    const pick = pdp.querySelector('input[name="size"]:checked, input[name="id"]:checked');
    if (!pick || document.body.dataset.state !== 'live') { low.textContent = ''; return; }
    let n = null;
    if ('stock' in pick.dataset && pick.dataset.stock !== '') n = +pick.dataset.stock;
    else if (win.units && pick.dataset.share) { const l = win.units[pdp.dataset.handle] ?? 0; n = l ? Math.max(1, Math.ceil(l * +pick.dataset.share)) : null; }
    const label = pick.dataset.size || pick.value;
    low.textContent = n != null && n > 0 && n <= T ? `Only ${n} left in ${label}.` : n === 0 ? `${label} just sold out.` : '';
  };
  pdp.addEventListener('change', showLow);
  document.addEventListener('sl:units', showLow);
  onState(showLow);

  // risk row: the real delivery date
  const eta = pdp.querySelector('[data-risk-eta]');
  if (eta) onState((st) => { const s = shipping(new Date(), st === 'pre' ? Date.parse(document.body.dataset.dropStart) : 0); eta.textContent = `By ${s.ground}`; });

  // recently viewed (this device only)
  try {
    const me = { h: pdp.dataset.handle, t: pdp.dataset.title, p: pdp.dataset.price, i: pdp.dataset.img, u: pdp.dataset.url };
    const list = (JSON.parse(localStorage.getItem('sl-recent')) || []).filter((x) => x.h !== me.h);
    const box = document.querySelector('[data-recent]');
    if (box && list.length) {
      box.querySelector('[data-recent-list]').innerHTML = list.slice(0, 4).map((x) => `<li><a class="recent__a" href="${esc(x.u)}"><img src="${esc(x.i)}" alt="" width="96" height="120" loading="lazy" decoding="async"><span>${esc(x.t)}</span><span class="mono small muted">$${Math.round(+x.p)}</span></a></li>`).join('');
      box.hidden = false;
    }
    localStorage.setItem('sl-recent', JSON.stringify([me, ...list].slice(0, 6)));
  } catch { /* storage off: no strip */ }
}

// exit intent: desktop pointer only, once per session, PDP and cart; never on scroll or touch
export function initExit() {
  const dlg = document.querySelector('[data-exit]');
  if (!dlg || config().exit?.on === false) return;
  const desktop = window.matchMedia('(hover: hover) and (pointer: fine) and (min-width: 900px)');
  const seen = () => { try { return sessionStorage.getItem('sl-exit') === '1'; } catch { return true; } };
  const arm = Date.now() + 4000; // ignore the first seconds on the page
  const onOut = (e) => {
    if (e.relatedTarget || e.clientY > 0 || Date.now() < arm || !desktop.matches || seen()) return;
    if (document.querySelector('.drawer:not([hidden])')) return;
    try { sessionStorage.setItem('sl-exit', '1'); } catch { /* ignore */ }
    document.removeEventListener('mouseout', onOut);
    openDialog(dlg, document.activeElement);
  };
  document.addEventListener('mouseout', onOut);
  dlg.addEventListener('click', (e) => { if (e.target.closest('[data-exit-close]')) closeDialog(dlg); });
}
export { toast, say };
