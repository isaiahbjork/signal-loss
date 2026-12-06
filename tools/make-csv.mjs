// Shopify product import CSV (variants, inventory, images, metafields) from data/catalog.json.
import fs from 'node:fs';
import path from 'node:path';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const cat = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/catalog.json'), 'utf8'));
const IMG = 'https://isaiahbjork.github.io/signal-loss/img/';
const REV = (await import(path.join(ROOT, 'tools/reviews.mjs'))).REVIEWS;
const cols = ['Handle', 'Title', 'Body (HTML)', 'Vendor', 'Product Category', 'Type', 'Tags', 'Published', 'Option1 Name', 'Option1 Value', 'Variant SKU', 'Variant Grams', 'Variant Inventory Tracker', 'Variant Inventory Qty', 'Variant Inventory Policy', 'Variant Fulfillment Service', 'Variant Price', 'Variant Requires Shipping', 'Variant Taxable', 'Image Src', 'Image Position', 'Image Alt Text', 'Status',
  'Drop units (product.metafields.custom.drop_units)', 'Fit true to size % (product.metafields.custom.fit_true)', 'Fit small % (product.metafields.custom.fit_small)', 'Fit large % (product.metafields.custom.fit_large)', 'Fit reviews (product.metafields.custom.fit_reviews)', 'Fit note (product.metafields.custom.fit_note)', 'Model name (product.metafields.custom.model_name)', 'Model height (product.metafields.custom.model_height)', 'Model size (product.metafields.custom.model_size)', 'Size chart (product.metafields.custom.size_chart)', 'Reviews (product.metafields.custom.reviews)', 'Complete the fit (product.metafields.custom.pairs)', 'After add, suggest (product.metafields.custom.post_add)'];
const refs = (h) => ({ 'Complete the fit (product.metafields.custom.pairs)': (cat.pairs[h] || []).join(', '), 'After add, suggest (product.metafields.custom.post_add)': cat.postAdd[h] || '' });
const badgeTag = () => ''; // badges are off: the product page and cards carry no bestseller / back-in-stock labels
const q = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const rows = [cols];
const grams = { Hoodie: 820, 'T-Shirt': 260, Jacket: 1150, Pants: 620, Headwear: 110, 'Long Sleeve': 300 };
for (const p of cat.products) {
  const open = p.sizes.filter((s) => !p.soldOut.includes(s));
  const per = Math.floor(p.units / open.length); let rest = p.units - per * open.length;
  const imgs = [['front', 'studio shot, front'], ['model', `worn by ${p.model.name}, ${p.model.height}, size ${p.model.wears}, with a height scale`], ['back', 'back'], ['detail', 'print close up']];
  const n = Math.max(p.sizes.length, imgs.length);
  for (let i = 0; i < n; i++) {
    const s = p.sizes[i];
    const qty = s ? (p.soldOut.includes(s) ? 0 : per + (rest-- > 0 ? 1 : 0)) : '';
    const first = i === 0;
    const img = imgs[i];
    const r = Object.fromEntries(cols.map((c) => [c, '']));
    r.Handle = p.handle;
    if (first) Object.assign(r, { Title: p.title, 'Body (HTML)': `<p>${p.description}</p><ul>${p.details.map((d) => `<li>${d}</li>`).join('')}</ul>`, Vendor: 'Signal Loss', 'Product Category': p.productType === 'Headwear' ? 'Apparel & Accessories > Clothing Accessories > Hats' : 'Apparel & Accessories > Clothing', Type: p.productType, Tags: `drop-07, dead-air, ${p.colour.toLowerCase()}${badgeTag(p.handle)}`, Published: 'TRUE', 'Option1 Name': 'Size', Status: 'active',
      'Drop units (product.metafields.custom.drop_units)': p.units, 'Fit true to size % (product.metafields.custom.fit_true)': p.fit.trueToSize, 'Fit small % (product.metafields.custom.fit_small)': p.fit.small, 'Fit large % (product.metafields.custom.fit_large)': p.fit.large, 'Fit reviews (product.metafields.custom.fit_reviews)': p.fit.reviews, 'Fit note (product.metafields.custom.fit_note)': p.fit.source,
      'Model name (product.metafields.custom.model_name)': p.model.name, 'Model height (product.metafields.custom.model_height)': p.model.height, 'Model size (product.metafields.custom.model_size)': p.model.wears,
      'Size chart (product.metafields.custom.size_chart)': JSON.stringify(p.measure), 'Reviews (product.metafields.custom.reviews)': JSON.stringify(REV[p.handle].map(([, city, stars, fit, text, reply]) => ({ city, stars, fit, text, reply: reply ? reply.replace(/sent [A-Z][a-z]+ a/, 'sent a').replace(/^Signal Loss: /, '') : '' }))), ...refs(p.handle) });
    if (s) Object.assign(r, { 'Option1 Value': s, 'Variant SKU': `${p.sku}-${s.replace(' ', '')}`, 'Variant Grams': grams[p.productType], 'Variant Inventory Tracker': 'shopify', 'Variant Inventory Qty': qty, 'Variant Inventory Policy': 'deny', 'Variant Fulfillment Service': 'manual', 'Variant Price': p.priceRange.minVariantPrice.amount, 'Variant Requires Shipping': 'TRUE', 'Variant Taxable': 'TRUE' });
    if (img) Object.assign(r, { 'Image Src': `${IMG}${p.handle}-${img[0]}-1200.webp`, 'Image Position': i + 1, 'Image Alt Text': `${p.title}, ${img[1]}` });
    rows.push(cols.map((c) => r[c]));
  }
}
// add-ons: socks (1 pair / 2-pack quantity tier), tote, sticker pack (also the gift with purchase). Not drop pieces: no drop_units.
const AG = { Socks: 90, Bag: 300, Stickers: 30 };
for (const a of cat.addons || []) {
  a.variants.forEach(([t, price], i) => {
    const r = Object.fromEntries(cols.map((c) => [c, '']));
    r.Handle = a.handle;
    if (!i) Object.assign(r, { Title: a.title, 'Body (HTML)': `<p>${a.blurb}</p>`, Vendor: 'Signal Loss', 'Product Category': a.productType === 'Stickers' ? '' : 'Apparel & Accessories', Type: a.productType, Tags: `add-on, dead-air${badgeTag(a.handle)}`, Published: 'TRUE', 'Option1 Name': a.variants.length > 1 ? 'Pack' : 'Title', Status: 'active', 'Image Src': `${IMG}${a.handle}-front-1200.webp`, 'Image Position': 1, 'Image Alt Text': `${a.title}, ${a.colour}` });
    Object.assign(r, { 'Option1 Value': a.variants.length > 1 ? t : 'Default Title', 'Variant SKU': `${a.sku}${a.variants.length > 1 ? '-' + t.replace(/\W+/g, '').toUpperCase() : ''}`, 'Variant Grams': AG[a.productType] * (t === '2-pack' ? 2 : 1), 'Variant Inventory Tracker': 'shopify', 'Variant Inventory Qty': Math.round(a.units / a.variants.length), 'Variant Inventory Policy': 'deny', 'Variant Fulfillment Service': 'manual', 'Variant Price': price.toFixed(2), 'Variant Requires Shipping': 'TRUE', 'Variant Taxable': 'TRUE' });
    rows.push(cols.map((c) => r[c]));
  });
}
fs.writeFileSync(path.join(ROOT, 'products.csv'), rows.map((r) => r.map(q).join(',')).join('\n') + '\n');
console.log('products.csv rows', rows.length - 1);
