// One config object for the upsell, reward and timer UI.
// Static storefront: generated defaults from catalog.js. Shopify: snippets/sl-config.liquid prints #sl-config
// from theme settings and real products (variant ids, prices, inventory), which replaces the defaults.
import { PRODUCTS as P0, CFG as C0, BASE } from './catalog.js';

let cfg = null;
export function config() {
  if (cfg) return cfg;
  let live = null;
  try { live = JSON.parse(document.getElementById('sl-config')?.textContent || 'null'); } catch { live = null; }
  cfg = live ? { ...C0, ...live, products: { ...live.products } } : { ...C0, products: P0 };
  return cfg;
}
export const product = (h) => config().products[h];
export const variantPrice = (h, title) => { const p = product(h); return p?.variants.find((v) => v.title === title)?.price ?? p?.price ?? 0; };
export { BASE };
