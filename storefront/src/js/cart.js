// Cart with two adapters: LocalCart (static storefront, localStorage) and ShopifyCart (theme, AJAX Cart API).
// Rewards, upsells and downsells sit on top of the adapter, so the same UI runs in both.
import { config, product, variantPrice, BASE } from './config.js';
import { openDialog, closeDialog } from './dialog.js';
import { shipping, span } from './time.js';
import { getState, win } from './state.js';

const C = () => config();
const LIMIT = () => C().limit || 2;
const money = (n) => `$${(+n).toFixed(2).replace(/\.00$/, '')}`;
const isShopify = () => typeof window.Shopify === 'object' && window.routes;
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]));
const owned = (c, h) => c.items.filter((i) => i.handle === h && !i.isGift).reduce((a, i) => a + i.qty, 0);
const limitMsg = (have) => `Limit ${LIMIT()} per customer. You already have ${have} in your bag.`;
const vid = (h, size) => product(h)?.variants.find((v) => v.title === size)?.id;

const LocalCart = {
  read() { try { return JSON.parse(localStorage.getItem('sl-cart')) || { items: [], note: '', gift: false }; } catch { return { items: [], note: '', gift: false }; } },
  write(c) { try { localStorage.setItem('sl-cart', JSON.stringify(c)); } catch { /* ignore */ } },
  async get() {
    const c = this.read();
    c.items = c.items.filter((i) => product(i.handle));
    const items = c.items.map((i) => {
      const p = product(i.handle);
      return { key: `${i.handle}:${i.size}${i.gift ? ':gift' : ''}`, handle: i.handle, size: i.size, qty: i.qty, isGift: !!i.gift, title: p.title, price: i.gift ? 0 : variantPrice(i.handle, i.size), img: p.img, url: p.url };
    });
    const paid = items.filter((i) => !i.isGift);
    const subtotal = paid.reduce((a, i) => a + i.qty * i.price, 0);
    return { items, note: c.note, gift: c.gift, count: items.reduce((a, i) => a + i.qty, 0), subtotal, ...demoDiscount(paid, subtotal) };
  },
  async add(handle, size, qty, _id, { gift = false } = {}) {
    const c = this.read();
    if (!gift) {
      const have = c.items.filter((i) => i.handle === handle && !i.gift).reduce((a, i) => a + i.qty, 0);
      if (have + qty > LIMIT()) return { error: limitMsg(have) };
    }
    const ex = c.items.find((i) => i.handle === handle && i.size === size && !!i.gift === gift);
    if (ex) ex.qty += qty; else c.items.push({ handle, size, qty, ...(gift ? { gift: true } : {}) });
    this.write(c);
    return { ok: true };
  },
  async set(key, qty) {
    const c = this.read();
    const [handle, size, g] = key.split(':');
    const gift = g === 'gift';
    const others = c.items.filter((i) => i.handle === handle && i.size !== size && !i.gift).reduce((a, i) => a + i.qty, 0);
    if (!gift) qty = Math.max(0, Math.min(qty, LIMIT() - others));
    c.items = c.items.map((i) => (i.handle === handle && i.size === size && !!i.gift === gift ? { ...i, qty } : i)).filter((i) => i.qty > 0);
    this.write(c);
  },
  async note(note, gift) { const c = this.read(); c.note = note; c.gift = gift; this.write(c); },
};

// Static storefront only: what Shopify's automatic discounts would apply (best of bundle 10% or the top tier, never both).
function demoDiscount(paid, subtotal) {
  let best = { discount: 0, discountLabel: '' };
  for (const b of C().bundles || []) {
    if (b.items.every((h) => paid.some((i) => i.handle === h))) {
      const d = Math.round(b.items.reduce((a, h) => a + paid.find((i) => i.handle === h).price, 0) * b.percent / 100);
      if (d > best.discount) best = { discount: d, discountLabel: `${b.title}, ${b.percent}% off the set` };
    }
  }
  const t = [...C().tiers].reverse().find((x) => x.percent && subtotal >= x.at);
  if (t) { const d = Math.round(subtotal * t.percent / 100 * 100) / 100; if (d > best.discount) best = { discount: d, discountLabel: `${t.percent}% off over $${t.at}` }; }
  return best;
}

const ShopifyCart = {
  async get() {
    const c = await (await fetch(`${window.routes.cart_url}.js`)).json();
    const items = c.items.map((i) => ({ key: i.key, handle: i.handle, size: i.variant_title || 'One size', qty: i.quantity, isGift: i.properties?._gift === 'yes', title: i.product_title, price: i.original_price / 100, img: i.image, url: i.url }));
    const subtotal = items.filter((i) => !i.isGift).reduce((a, i) => a + i.qty * i.price, 0);
    // real discounts only: whatever the store's automatic discounts applied (bundle, tier, the gift's $0)
    const giftValue = items.filter((i) => i.isGift).reduce((a, i) => a + i.qty * i.price, 0);
    const discount = Math.max(0, c.total_discount / 100 - giftValue);
    const app = (c.cart_level_discount_applications || []).concat(...c.items.map((i) => i.line_level_discount_allocations?.map((x) => x.discount_application) || [])).find((a) => a && !/gift/i.test(a.title));
    return { items, note: c.note || '', gift: c.attributes?.gift === 'yes', count: c.item_count, subtotal, discount, discountLabel: app?.title || 'Discount' };
  },
  async add(handle, size, qty, variantId, { gift = false } = {}) {
    const cur = await this.get();
    if (!gift) { const have = owned(cur, handle); if (have + qty > LIMIT()) return { error: limitMsg(have) }; }
    const id = variantId || vid(handle, size);
    const r = await fetch(`${window.routes.cart_add_url}.js`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ items: [{ id: Number(id), quantity: qty, ...(gift ? { properties: { _gift: 'yes' } } : {}) }] }) });
    if (!r.ok) return { error: (await r.json()).description || 'Could not add that size.' };
    return { ok: true };
  },
  async set(key, qty) { await fetch(`${window.routes.cart_change_url}.js`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: key, quantity: Math.min(qty, LIMIT()) }) }); },
  async note(note, gift) { await fetch(`${window.routes.cart_update_url}.js`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ note, attributes: { gift: gift ? 'yes' : 'no' } }) }); },
};

export const cart = () => (isShopify() ? ShopifyCart : LocalCart);

// ---------- rewards ----------
export function tierState(sub) {
  const tiers = C().tiers;
  const next = tiers.find((t) => sub < t.at);
  const max = tiers[tiers.length - 1].at;
  return { tiers, next, gap: next ? Math.ceil((next.at - sub) * 100) / 100 : 0, max, done: tiers.filter((t) => sub >= t.at) };
}
const freeShip = (sub) => sub >= C().tiers[0].at;

// gift with purchase: added at its tier, removed (with a note) when the bag drops below it
async function syncGift(c) {
  const g = C().gift; const tier = C().tiers.find((t) => t.gift);
  if (!g || !tier || !product(g)) return c;
  const line = c.items.find((i) => i.isGift);
  const ok = c.subtotal >= tier.at;
  if (ok && !line) { await cart().add(g, product(g).variants[0].title, 1, product(g).variants[0].id, { gift: true }); say(`${product(g).title} added free: your bag is over ${money(tier.at)}.`); return cart().get(); }
  if (!ok && line) { await cart().set(line.key, 0); say(`The free ${product(g).title} came off: your bag dropped under ${money(tier.at)}.`); giftDropped = true; return cart().get(); }
  return c;
}

// ---------- session UI state (not stored: a reload starts clean, nothing nags twice) ----------
let lastAdded = null; // handle added from a product page or card
let postDismissed = false;
let downsell = null; // { handle, title, size, price }
let giftDropped = false;

const ic = (n) => `<svg class="icon" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const thumb = (h) => `<img src="${product(h).img}" alt="" width="56" height="70" loading="lazy" decoding="async">`;
const pre = () => getState() === 'pre';
function addRow(h, { label = 'Add', size, prefer, note = '', cls = '' } = {}) {
  const p = product(h); if (!p) return '';
  const vs = p.variants.filter((v) => v.available);
  if (!vs.length) return '';
  const want = size || prefer;
  const pick = want && vs.find((v) => v.title === want) ? want : vs[0].title;
  const sel = vs.length > 1 && !size
    ? `<label class="sr-only" for="up-${h}-${cls}">${esc(p.title)}, ${p.drop ? 'size' : 'option'}</label><select class="mini-sel mono" id="up-${h}-${cls}" data-up-size>${vs.map((v) => `<option value="${esc(v.title)}" ${v.title === pick ? 'selected' : ''}>${esc(v.title)}${p.drop ? '' : ` · ${money(v.price)}`}</option>`).join('')}</select>`
    : `<input type="hidden" data-up-size value="${esc(pick)}">`;
  const locked = p.drop && pre();
  return `<div class="up ${cls}" data-up="${h}">
    ${thumb(h)}<div class="up__t"><p>${p.url ? `<a href="${p.url}">${esc(p.title)}</a>` : esc(p.title)}${size ? `, ${esc(size)}` : ''}</p><p class="mono small muted">${money(variantPrice(h, pick))}${note ? ` · ${note}` : ''}</p></div>
    <div class="up__go">${sel}${locked ? `<span class="mono small muted">Unlocks ${esc(C().drop.label)}</span>` : `<button type="button" class="btn btn--sm" data-up-add aria-label="${label} ${esc(p.title)}">${label}</button>`}</div>
  </div>`;
}

function timerHTML() {
  const d = C().drop; const now = Date.now();
  const start = win.start || Date.parse(d.start);
  const end = start + (Date.parse(d.end) - Date.parse(d.start));
  let phase, html;
  if (now < start) { phase = 'pre'; html = `Drop ${d.number} opens in <b data-span="${start}">${span(start - now)}</b>. Drop pieces unlock at 12:00 ET; nothing is reserved before then.`; }
  else if (now < end) { phase = 'live'; html = `Drop ${d.number} closes in <b data-span="${end}">${span(end - now)}</b>, or sooner if the units run out. No restock after.`; }
  else { phase = 'off'; html = `Drop ${d.number} is off air. Drop ${C().next.number} opens ${esc(C().next.label)}.`; }
  return { phase, html: `<p class="cart__timer mono" data-phase="${phase}"><span>${html}</span></p>` };
}
function cutoffHTML(c) {
  const hasDrop = c.items.some((i) => product(i.handle)?.drop);
  const dropAt = Date.parse(C().drop.start);
  const s = shipping(pre() ? new Date() : new Date(Math.max(Date.now(), dropAt)), pre() && hasDrop ? (win.start || dropAt) : 0); // nothing arrives before the drop
  const why = { weekend: 'no dispatch on weekends', holiday: 'post office holiday', after: `after the ${s.cutoffLabel} cutoff` }[s.why] || '';
  return { s, html: `<p class="cart__cutoff mono">${s.cutoff ? `Order in <b>${s.cutoff}</b> for dispatch today from Detroit` : `Dispatches ${s.shipLabel}${pre() && hasDrop ? ', the day after the drop opens' : why ? ` (${why})` : ''}`}</p>` };
}
function tiersHTML(c) {
  const t = tierState(c.subtotal);
  const g = C().gift && product(C().gift);
  const cap = (x) => x.charAt(0).toUpperCase() + x.slice(1);
  const msg = !t.next ? `All ${t.tiers.length} rewards unlocked: ${t.tiers.map((x) => x.short.toLowerCase()).join(', ').replace(/, ([^,]*)$/, ' and $1')}.`
    : `${t.done.length ? `${cap(t.done[t.done.length - 1].label.replace('the ', ''))} unlocked. ` : ''}<b>${money(t.gap)}</b> more for ${t.next.label}.`;
  return `<div class="tiers" role="group" aria-label="Bag rewards">
    <p class="tiers__msg" data-tier-msg>${msg}</p>
    <div class="tiers__track" aria-hidden="true"><span class="tiers__fill" style="--p:${Math.min(1, c.subtotal / t.max).toFixed(3)}"></span>${t.tiers.map((x) => `<span class="tiers__tick ${c.subtotal >= x.at ? 'is-on' : ''}" style="--x:${(x.at / t.max).toFixed(3)}"></span>`).join('')}</div>
    <ol class="tiers__steps">${t.tiers.map((x) => `<li class="${c.subtotal >= x.at ? 'is-on' : ''}" style="--x:${(x.at / t.max).toFixed(3)}"><span class="mono tiers__at">${x.gift && g ? `<img src="${g.img}" alt="" width="16" height="20" loading="lazy">` : ''}${money(x.at)}</span><span>${esc(x.short)}${c.subtotal >= x.at ? `<span class="sr-only">, unlocked</span>` : ''}</span></li>`).join('')}</ol>
  </div>`;
}
function gapHTML(c, t) {
  const skip = new Set([C().gift, postAddFor(c)]);
  const cand = (C().gap || []).filter((h) => product(h) && !skip.has(h) && !c.items.some((i) => i.handle === h && !i.isGift) && owned(c, h) < LIMIT());
  cand.sort((a, b) => { const pa = product(a).price, pb = product(b).price; const ca = pa >= t.gap, cb = pb >= t.gap; return ca !== cb ? (ca ? -1 : 1) : ca ? pa - pb : pb - pa; });
  const picks = cand.slice(0, t.gap > 40 ? 1 : 2);
  if (!picks.length) return '';
  return `<div class="gap"><p class="small muted">${money(t.gap)} to ${t.next.label}. ${picks.some((h) => product(h).price >= t.gap) ? 'One add closes it:' : 'Small adds that count toward it:'}</p>${picks.map((h) => addRow(h, { cls: 'gap' })).join('')}</div>`;
}
function postAddFor(c) {
  if (!lastAdded || postDismissed) return null;
  const m = C().postAdd || {};
  const h = m[lastAdded] || m.default;
  if (!h || h === lastAdded || !product(h) || c.items.some((i) => i.handle === h && !i.isGift)) return null;
  return h;
}
// After a piece goes in the bag (the one place an upsell belongs): the rest of its fit, in the size just picked,
// and what the set costs. Falls back to the single after-add suggestion (theme setting / custom.post_add).
function postAddHTML(c) {
  if (!lastAdded || postDismissed) return '';
  const inBag = (h) => c.items.some((i) => i.handle === h && !i.isGift);
  const added = c.items.find((i) => i.handle === lastAdded && !i.isGift);
  const pairs = ((C().pairs || {})[lastAdded] || []).filter((h) => product(h) && !inBag(h) && owned(c, h) < LIMIT()).slice(0, 1);
  const one = postAddFor(c);
  const rows = pairs.length ? pairs : one ? [one] : [];
  if (!rows.length) return '';
  const b = (C().bundles || []).find((x) => x.items.includes(lastAdded));
  const missing = b ? b.items.filter((h) => !inBag(h)) : [];
  const full = b ? b.items.reduce((a, h) => a + (product(h)?.price || 0), 0) : 0;
  const set = b && missing.length && missing.length < b.items.length && missing.every((h) => product(h))
    ? `<p class="post__set small"><span class="mono">${esc(b.title)}</span> Add ${missing.map((h) => `the ${esc(product(h).title)}`).join(' and ')} and the set is <b class="mono">${money(full - Math.round(full * b.percent / 100))}</b> instead of <s class="mono">${money(full)}</s>, ${b.percent}% off at checkout.</p>` : '';
  return `<div class="post" role="group" aria-labelledby="post-t"><p class="post__t" id="post-t"><span class="ok" aria-hidden="true">✓</span> <span>Added the ${esc(added?.title || product(lastAdded)?.title || 'piece')}${added && !/pair|pack|one size/i.test(added.size) ? `, ${esc(added.size)}` : ''}. <b>Complete the fit</b></span></p>${rows.map((h) => addRow(h, { cls: 'post', prefer: added?.size })).join('')}${set}<button type="button" class="post__x link small" data-post-x>No thanks</button></div>`;
}
function downsellHTML(c) {
  if (!downsell) return '';
  const d = C().downsell;
  const app = d.apparel !== downsell.handle && product(d.apparel)?.variants.find((v) => v.title === downsell.size && v.available) && owned(c, d.apparel) === 0 ? d.apparel : null;
  const entry = product(d.entry) && owned(c, d.entry) === 0 && !c.items.some((i) => i.isGift && i.handle === d.entry) ? d.entry : null;
  if (!app && !entry) return '';
  return `<div class="down" role="group" aria-labelledby="down-t"><p id="down-t" class="small">${esc(downsell.title)} is out. If ${money(downsell.price)} was the problem, these are still Drop ${C().drop.number}:</p>
    ${app ? addRow(app, { size: downsell.size, cls: 'down' }) : ''}${entry ? addRow(entry, { cls: 'down', note: 'the smallest way in' }) : ''}
    <button type="button" class="down__x icon-btn" data-down-x aria-label="Dismiss suggestion">${ic('close')}</button></div>`;
}
function tierUpHTML(i) {
  // quantity tier: a single pair of socks can become the 2-pack at the 2-pack price
  const p = product(i.handle); if (i.isGift || !p || p.drop || p.variants.length < 2 || i.qty !== 1) return '';
  const cur = p.variants.find((v) => v.title === i.size); const up = p.variants[p.variants.indexOf(cur) + 1];
  if (!cur || !up || !up.available) return '';
  const save = cur.price * 2 - up.price;
  return save > 0 ? `<button type="button" class="line__tier link small" data-tier-up="${esc(i.key)}" data-to="${esc(up.title)}">Make it a ${esc(up.title)}: ${money(up.price - cur.price)} more, save ${money(save)}</button>` : '';
}
function payIcons() {
  const tpl = document.getElementById('sl-pay');
  if (tpl) return tpl.innerHTML;
  return `<ul class="pay" aria-label="We accept">${['Visa', 'Mastercard', 'Amex', 'Discover', 'Shop Pay', 'Apple Pay', 'Google Pay'].map((n) => `<li class="mono">${n}</li>`).join('')}</ul>`;
}

function renderInto(el, c) {
  const tm = timerHTML();
  if (!c.items.length) {
    const six = Object.values(C().products || {}).filter((p) => p && p.drop && p.url).slice(0, 6);
    const row = six.length ? `<ul class="cart-empty__row">${six.map((p) => `<li><a href="${p.url}"><img src="${p.img}" alt="" width="120" height="150" loading="lazy" decoding="async"><span>${esc(p.title)}</span></a></li>`).join('')}</ul>` : '';
    el.innerHTML = `${tm.html}<div class="cart-empty"><p class="h-sm">Your bag is quiet.</p><p class="muted">${pre() ? `Drop ${C().drop.number} opens ${C().drop.label}. Six pieces, 300 units, limit 2 each.` : 'Drop pieces go fast; nothing is held until checkout.'} Free US shipping over ${money(C().tiers[0].at)}.</p><a class="btn btn--red" href="${BASE}shop.html">See the drop</a>${row}</div>${downsellHTML(c)}`;
    return;
  }
  const { s, html: cut } = cutoffHTML(c);
  const ship = freeShip(c.subtotal) ? 0 : C().shipFlat;
  const total = c.subtotal - c.discount + ship;
  const giftLine = c.items.find((i) => i.isGift);
  const giftTier = C().tiers.find((t) => t.gift);
  el.innerHTML = `<div class="cart" tabindex="-1">
    <div class="cart__main">
    <div class="cart__clocks">${tm.html}${cut}</div>
    ${tiersHTML(c)}
    <ul class="cart__lines">${c.items.map((i) => `<li class="line ${i.isGift ? 'line--gift' : ''}">
      <img class="line__img" src="${i.img}" alt="" width="88" height="110" loading="lazy">
      <div><p class="line__t">${i.url ? `<a href="${i.url}">${esc(i.title)}</a>` : esc(i.title)}</p><p class="line__meta">${i.isGift ? `Free over ${money(giftTier?.at || 0)}. Comes off if the bag drops below.` : `${/pair|pack|size/i.test(i.size) ? esc(i.size) : `Size ${esc(i.size)}`}${product(i.handle)?.drop ? ' · numbered at packing' : ''}`}</p>
        ${i.isGift ? '' : `<div class="stepper stepper--sm" role="group" aria-label="Quantity, ${esc(i.title)} ${esc(i.size)}"><button type="button" class="stepper__b" data-line="${esc(i.key)}" data-d="-1" aria-label="${i.qty === 1 ? 'Remove' : 'One fewer'}">−</button><input class="mono" value="${i.qty}" readonly aria-label="Quantity" tabindex="-1"><button type="button" class="stepper__b" data-line="${esc(i.key)}" data-d="1" aria-label="One more" ${owned(c, i.handle) >= LIMIT() ? 'disabled' : ''}>+</button></div>${tierUpHTML(i)}`}</div>
      <div class="line__r"><p class="line__price mono">${i.isGift ? 'Free' : money(i.price * i.qty)}</p>${i.isGift ? '' : `<button type="button" class="line__rm" data-line="${esc(i.key)}" data-rm>Remove</button>`}</div>
    </li>`).join('')}</ul>
    ${downsellHTML(c)}
    ${(() => { const post = postAddHTML(c); if (post) return post; const t = tierState(c.subtotal); return t.next ? gapHTML(c, t) : ''; })()}
    ${giftDropped && !giftLine ? `<p class="small muted cart__giftnote">The free sticker pack came off when the bag went under ${money(giftTier?.at || 0)}. It comes back on its own if you go over again.</p>` : ''}
    <details class="cart__gift" ${c.gift ? 'open' : ''}><summary>This is a gift</summary>
      <label><input type="checkbox" data-gift ${c.gift ? 'checked' : ''}> Leave prices off the packing slip</label>
      <label for="gift-note-${el.dataset.cartPage !== undefined ? 'p' : 'd'}" class="sr-only">Gift note (optional)</label><textarea id="gift-note-${el.dataset.cartPage !== undefined ? 'p' : 'd'}" maxlength="200" placeholder="Gift note, printed on the card (optional, 200 characters)" data-gift-note>${esc(c.note)}</textarea></details>
    </div>
    <div class="cart__side">
    <div class="cart__sum"><p><span>Subtotal</span><span class="mono">${money(c.subtotal)}</span></p>
      ${c.discount ? `<p class="is-disc"><span>${esc(c.discountLabel)}</span><span class="mono">−${money(c.discount)}</span></p>` : ''}
      <p><span>Shipping</span><span class="mono">${ship ? money(ship) : 'Free'}</span></p><p class="small muted"><span>${ship ? `Free over ${money(C().tiers[0].at)}` : 'USPS Ground Advantage'}</span><span>Tax at checkout</span></p>
      <p class="is-total"><span>Total</span><span class="mono" data-total>${money(total)}</span></p>
      ${C().pay4 === false ? '' : `<p class="small cart__pay4">or 4 interest-free payments of <b class="mono">${money(Math.round(total / 4 * 100) / 100)}</b> with <span class="shoppay">Shop&nbsp;Pay</span> Installments</p>`}</div>
    <p class="cart__eta"><span>Arrives by <b>${s.ground}</b> with USPS Ground Advantage, or <b>${s.express}</b> with UPS 2nd Day (+$14).</span></p>
    <div class="cart__actions">
      <button type="button" class="btn btn--red btn--block" data-checkout>Checkout as guest</button>
      <p class="cart__note">No account needed. Free returns and size swaps for 30 days.</p>
      ${isShopify() ? '' : `<p class="cart__or">or express</p><div class="cart__express" data-express><button type="button" data-checkout>Shop Pay</button><button type="button" data-checkout>Apple Pay</button><button type="button" data-checkout>Google Pay</button></div>`}
      ${payIcons()}
      <p class="cart__msg" data-cart-msg hidden></p>
    </div>
    </div>
  </div>`;
}

// polite announcements from one persistent region (a re-rendered region would not be read)
let liveEl;
export function say(msg) {
  if (!liveEl) { liveEl = document.createElement('p'); liveEl.className = 'sr-only'; liveEl.setAttribute('aria-live', 'polite'); document.body.append(liveEl); }
  liveEl.textContent = ''; setTimeout(() => (liveEl.textContent = msg), 60);
}

let bodies = [];
let lastTierMsg = '';
export async function refresh({ sync = true } = {}) {
  let c = await cart().get();
  if (sync) c = await syncGift(c);
  const paidCount = c.items.filter((i) => !i.isGift).reduce((a, i) => a + i.qty, 0);
  document.querySelectorAll('[data-cart-count]').forEach((n) => (n.textContent = paidCount));
  bodies.forEach((b) => renderInto(b, c));
  document.querySelectorAll('[data-dyn-checkout]').forEach((n) => (n.hidden = !c.items.length)); // Shopify's real express buttons sit outside the re-rendered body
  const t = document.querySelector('[data-tier-msg]')?.textContent || '';
  if (t && t !== lastTierMsg && lastTierMsg) say(t);
  lastTierMsg = t;
  return c;
}

export function initCart() {
  bodies = [...document.querySelectorAll('[data-cart-body]')];
  const drawer = document.querySelector('[data-cart-drawer]');
  document.addEventListener('click', async (e) => {
    const t = e.target.closest('button, a');
    if (!t) return;
    if (t.matches('[data-cart-open]')) { e.preventDefault(); const a = document.activeElement; const from = a && a !== document.body && !t.contains(a) && !drawer.contains(a) ? a : t; await refresh(); openDialog(drawer, from); document.querySelector('.toast')?.remove(); }
    else if (t.matches('[data-cart-close]')) closeDialog(drawer);
    else if (t.matches('[data-line][data-d]')) {
      const c = await cart().get(); const l = c.items.find((i) => i.key === t.dataset.line);
      if (l.qty + Number(t.dataset.d) <= 0) return remove(l, drawer);
      await cart().set(l.key, l.qty + Number(t.dataset.d)); await refresh(); focusAfter(t);
    } else if (t.matches('[data-rm]')) { const c = await cart().get(); remove(c.items.find((i) => i.key === t.dataset.line), drawer); }
    else if (t.matches('[data-up-add]')) {
      const row = t.closest('[data-up]'); const h = row.dataset.up; const size = row.querySelector('[data-up-size]').value;
      const fromDown = !!t.closest('.down');
      if (await addToBag(h, size, 1, vid(h, size), { source: 'cart' })) {
        if (fromDown) { downsell = null; }
        (drawer.hidden ? bodyOf(t)?.querySelector('.cart') : drawer.querySelector('.drawer__panel'))?.focus?.();
      }
    } else if (t.matches('[data-post-x]')) { postDismissed = true; await refresh({ sync: false }); drawer.querySelector('.drawer__panel')?.focus(); }
    else if (t.matches('[data-down-x]')) { downsell = null; await refresh({ sync: false }); say('Suggestion dismissed.'); (document.querySelector('[data-cart-drawer]:not([hidden]) .drawer__panel') || document.querySelector('[data-cart-page]'))?.focus?.(); }
    else if (t.matches('[data-tier-up]')) {
      const c = await cart().get(); const l = c.items.find((i) => i.key === t.dataset.tierUp);
      await cart().set(l.key, 0); await cart().add(l.handle, t.dataset.to, 1, vid(l.handle, t.dataset.to));
      await refresh(); say(`Switched to the ${t.dataset.to}.`); drawer.querySelector('.drawer__panel')?.focus();
    } else if (t.matches('[data-checkout]')) {
      if (isShopify()) { location.href = window.routes.checkout_url || '/checkout'; return; }
      const m = t.closest('.cart').querySelector('[data-cart-msg]');
      m.hidden = false; m.textContent = 'Checkout continues on Shopify\'s hosted checkout, guest checkout first. Nothing has been charged.';
    }
  });
  document.addEventListener('click', (e) => { if (e.target.matches('.drawer__scrim[data-cart-close]')) closeDialog(drawer); });
  document.addEventListener('change', async (e) => {
    if (e.target.matches('[data-gift], [data-gift-note]')) {
      const root = e.target.closest('.cart');
      await cart().note(root.querySelector('[data-gift-note]').value, root.querySelector('[data-gift]').checked);
    }
  });
  // timers: minute resolution, text only (no live region), phase changes announced once
  let phase = null;
  setInterval(() => {
    document.querySelectorAll('[data-span]').forEach((b) => (b.textContent = span(+b.dataset.span - Date.now())));
    const p = document.querySelector('.cart__timer')?.dataset.phase;
    const now = timerHTML().phase;
    if (p && p !== now) { refresh({ sync: false }); if (phase) say(now === 'live' ? `Drop ${C().drop.number} is live.` : `Drop ${C().drop.number} has closed.`); }
    phase = now;
  }, 15000);
  refresh();
}
const bodyOf = (t) => t.closest('[data-cart-body]');
async function remove(l, drawer) {
  if (!l) return;
  await cart().set(l.key, 0);
  const d = C().downsell;
  if (!l.isGift && l.price >= (d?.minPrice ?? Infinity)) downsell = { handle: l.handle, title: l.title, size: l.size, price: l.price };
  const c = await refresh();
  say(`${l.title} removed. Bag: ${c.count}.${downsell ? ' A lower-priced option is shown below.' : ''}`);
  const scope = drawer.hidden ? document.querySelector('[data-cart-page]') : drawer;
  (scope?.querySelector('.down [data-up-add]') || scope?.querySelector('.drawer__panel, .cart'))?.focus?.();
}
function focusAfter(t) {
  const sel = `[data-line="${CSS.escape(t.dataset.line)}"][data-d="${t.dataset.d}"]`;
  const again = document.querySelector(sel);
  (again && !again.disabled ? again : document.querySelector('.drawer__panel'))?.focus();
}

export const inBag = async (h) => owned(await cart().get(), h);
export async function addToBag(handle, size, qty, variantId, { source = 'main', title } = {}) {
  const p = product(handle);
  if (p?.drop && pre()) { toast(`Drop pieces unlock ${C().drop.label}.`); return false; }
  const r = await cart().add(handle, size, qty, variantId || vid(handle, size));
  if (r.error) { toast(r.error); return false; }
  if (source === 'main') { lastAdded = handle; postDismissed = false; }
  downsell = null;
  const c = await refresh();
  const btn = document.querySelector('.bag-btn');
  btn?.classList.add('is-bump'); setTimeout(() => btn?.classList.remove('is-bump'), 900);
  const msg = `Added ${p?.title || title || 'piece'}${/^(S|M|L|XL|XXL|XS|\d+)$/.test(size) ? `, size ${size}` : `, ${size}`}. Bag: ${c.count}.`;
  if (document.querySelector('[data-cart-drawer]:not([hidden])')) say(msg); else toast(msg);
  return true;
}

let toastT;
export function toast(msg) {
  let t = document.querySelector('.toast');
  if (!t) { t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); document.body.append(t); }
  t.textContent = msg;
  clearTimeout(toastT); toastT = setTimeout(() => t.remove(), 3600);
}
