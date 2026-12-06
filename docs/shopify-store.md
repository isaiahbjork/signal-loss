# Push the Signal Loss theme to a Shopify store

Live Shopify store: https://signal-loss-demo.myshopify.com (password: showgh) · test payments: card number 1, any future expiry, any CVC

The theme is live on the dev store `signal-loss-demo` (theme 195004661944, published), and the store is fully set up. `python3 tools/shopify_setup.py` does steps 2 to 5 below through the Shopify CLI (`shopify store execute`). Push theme changes with `shopify theme push --path theme --store signal-loss-demo.myshopify.com --theme 195004661944 --allow-live`. The manual steps below still apply to any other store.

The Signal Loss theme (195004661944) is the published theme on `signal-loss-demo`, and the store is named "Signal Loss". Products, pages, menus, discounts, shipping and the test payment gateway are set up, so add to bag, the bag drawer and Shopify checkout all work with real data. `tools/shopify_setup.py` rebuilds everything from `products.csv` and `data/catalog.json` through `shopify store execute` (steps: `defs products refs publish collection pages blog menus discounts shipping theme`).

The drop opens Fri Dec 11, 12:00 ET, so before then the store shows the countdown: drop pieces can't be added, but the add-ons can. Add `?state=live` to any URL to preview the live drop for that browser session, with real inventory in the units-left bars, quick add and the post-add upsells (`?t=10` flips the countdown in 10 seconds). Checkout is real Shopify checkout in test mode. It was reached with hoodie + cargo + beanie + socks: free sticker pack, 10% off over $300, test gateway (`store-checkout.png`). No order was placed.

**What's in the store**
- Metafield definitions: 13 product fields in `custom` (drop_units, fit_true / small / large, fit_reviews, fit_note, model_name / height / size, size_chart JSON, reviews JSON, pairs as a product list, post_add as a product), plus `custom.drop_number` and `custom.sold_out_in` on blog articles.
- 9 products from `products.csv` via `productSet`: the six Drop 07 pieces plus socks, tote and sticker pack. Each has its variants, per-size stock (Dead Air Hoodie XXL and Off-Air Work Jacket S at 0), weights, studio and worn photos, and metafields. "Complete the fit" (`custom.pairs`) and post-add (`custom.post_add`) are linked to real products. All 9 are published to the Online Store.
- Collections: "Drop 07 / Dead Air" (`drop-07-dead-air`, the six pieces, which Theme settings > Drop collection points to) and "Add-ons". "Counts toward rewards" is an unpublished smart collection of everything but the sticker pack, used by the gift discount.
- Pages: "The 313" (template `page.the-313`, with its Lookbook page set so the map and plates tune the dial), "Lookbook" (`page.lookbook`) and "Get the text" (`page.notify`: notify form plus the XXL raffle).
- Blog "Archive" with Drops 01 to 06. Each article has its drop number, sell-out time, the piece's image and "what we changed after".
- Menus: `main-menu` (Drop 07, Shop, Lookbook, Archive, The 313), `footer` (Shop column) and `footer-help` (Help column).
- Theme settings: drop collection, notify page, gift product, add-ons, the set, downsell pieces. Lookbook hotspots point at real products on the home dial and the lookbook page.
- Discounts: **Free sticker pack over $175** (automatic Buy X Get Y: $175 of anything else gets one sticker pack free; the theme adds and removes the `_gift` line). **10% off orders over $300** (automatic). **The Dead Air fit** (automatic: 10% off hoodie, cargo and beanie once 3 of them are in the bag; it doesn't combine with the 10% order discount, and Shopify applies whichever saves more). **TEXTLIST** (code: one sticker pack free with any order, once per customer; this is the text-list promise in the exit offer).
- Shipping (US): Standard $8 under $100, Free shipping from $100, Express $15. These match the bag's first tier and `ship_flat`. The dev store's default "free over $70" rate was removed.
- Payments: the test payment gateway is active.

**Theme bugs fixed against real data**
- Add-ons (socks, tote, stickers) were locked behind the countdown on their product pages and cards, even though the bag sells them any time. Now only drop pieces (with `custom.drop_units`) wait for the drop. Add-ons show "Add-on · not numbered" and no units bar.
- Sold-out sizes had no raffle note on the product page. It now reads "XXL goes by raffle to the text list… Enter the raffle", linking to the notify page. On Shopify the size sheet's raffle link pointed at `notify.html`, which 404s. It now uses the new Theme settings > Drop > Notify / raffle page.
- The raffle was only page text on Shopify. It is now a real customer form in the notify section: entries become customers tagged `raffle, raffle-xxl, drop-07` plus a `zip-NNNNN` tag, with validation and a success message.
- Notify forms: the Text / Email switch had no script on Shopify, and Shopify's customer form needs an email, so text sign-ups would fail. The form is now one email field until "Text sign-ups (needs an SMS app)" is turned on. It validates, posts the real form (tagged `drop-notify, drop-07`) and shows the success message on the form that was sent.
- "Theme editor preview: Show the live state" leaked onto the public storefront. It is now editor-only, as its label says.
- The collection bar showed Shopify's first filter, Availability ("Out of stock 2" next to "In stock 6"). It now shows in-page type filters as in the static build (Tops, Bottoms, Outerwear, Headwear, Add-ons), and the drop count shows only on the drop collection.
- The bag promised "4 interest-free payments with Shop Pay Installments" on a store without Shop Pay. That line now shows only when Shop Pay is enabled.
- People Mover hotspots sat on the train instead of the model (now taken from `data/hotspots.json`). The lookbook page had no h1. The hang tag read `###/80` instead of `###/080`. The footer had no link columns.

**Not done (needs an app or a paid plan)**
- Text-message sign-ups and the 11:55 ET drop-day text: these need an SMS app (Klaviyo, Postscript, Attentive) or Shopify Flow plus SMS. Until then the notify form collects emails tagged `drop-notify`.
- An exact "all three pieces" set discount needs a bundles or Functions discount app. The native version is 10% off the three pieces once 3 of them are in the bag. The full set is $308, so the 10%-over-$300 tier always matches or beats it at checkout.
- A hard "limit 2 per customer" at checkout needs a Checkout Rules / Functions app (Shopify Plus). The theme cart enforces it on every add path.
- Product reviews: the fit notes are metafield JSON. A reviews app can replace them through the product section's `@app` block.
- Raffle winners' private checkout links are manual (draft orders).
- Shop Pay, Apple Pay and installments need Shopify Payments, which a dev store doesn't have; checkout uses the test gateway.
- Dev stores show Shopify's own password page. The theme's `password` template is used only on a paid plan.
- The raffle and notify forms were checked up to the hand-off to Shopify. Shopify's hCaptcha bot check guards customer forms, so the automated test didn't complete a submission (and won't try to get around it).


## 1. Install the theme
Option A, upload the zip: Online Store > Themes > Add theme > Upload zip file > pick `theme.zip`.

Option B, Shopify CLI:
```bash
npm i -g @shopify/cli
cd theme
shopify theme check                 # 0 offenses at handoff
shopify theme dev --store your-store.myshopify.com    # live preview with hot reload
shopify theme push --unpublished --store your-store.myshopify.com
```

## 2. Create the metafield definitions (Settings > Custom data > Products)
All in namespace `custom`:

| Key | Type | Used for |
|---|---|---|
| drop_units | Integer | units made, the denominator of the units-left bar ("41 / 80") |
| fit_true, fit_small, fit_large | Integer | fit sub-score bar ("Runs: true to size, 78%") |
| fit_reviews | Integer | review count |
| fit_note | Single line text | where the fit data comes from ("Same blank as Drop 05...") |
| model_name, model_height, model_size | Single line text | "Marcus is 6'1" and wears L" |
| size_chart | JSON | `{ "kind": "top|bottom|hat", "cols": [...], "rows": { "S": [24, 27, 22] } }` |
| reviews | JSON | fit notes: a list of `{ city, stars, fit, text, reply }` (no names are shown), or swap in a reviews app via the @app block |
| pairs | List of products | "Complete the fit" in the bag after this product is added (the first one is offered, in the size just picked) |
| post_add | Product | the add-on suggested in the bag after an add when the product has no pairs |

The product page stays quiet on purpose: no star rating next to the price, no badges, no installments line, no upsell blocks. The fit line links to the fit notes further down.

Blog articles (Settings > Custom data > Blog posts): `custom.drop_number` (single line text), `custom.sold_out_in` (single line text, "1:54").

## 3. Import products
Products > Import > `products.csv`. It creates the six Drop 07 products plus three add-ons (Static Crew Socks with a "1 pair / 2-pack" option, Dead Air Tote, Station Sticker Pack) with sizes, real inventory per size (sold-out sizes at 0), weights, images (hosted on the GitHub Pages demo) and every metafield above. If the import skips the product-reference columns (pairs, fallback, post_add), set them in each product's metafields panel; the handles are in the CSV. Then make a collection "Drop 07 / Dead Air" and add them.

## 4. Theme settings (Customize > Theme settings > Drop)
- Drop starts at: `2026-12-11T17:00:00Z` (12:00 ET). The countdown flips to LIVE on its own at that moment.
- Drop collection: the collection from step 3.
- Theme editor preview: switch to "Show the live state" to style the live grid before Friday. It only applies inside the editor.

## 4b. Rewards, upsells, timers (Customize > Theme settings)
- **Drop:** "Drop closes at" `2026-12-14T04:59:00Z` and the next drop label. The bag counts down to the real open, then the real close, then names the next drop. Never set a rolling time.
- **Shipping:** time zone, cutoff hour, no-dispatch days (one `YYYY-MM-DD` per line), flat rate under the free tier.
- **Cart rewards:** milestones $100 / $175 / $300, labels, gift product = Station Sticker Pack, 10%.
- **Upsells and downsells** (all of them live in the bag, never on the product page): add-on list (socks, tote, stickers), default after-add suggestion (socks), **the set** shown in the bag after one of its pieces is added (name "The Dead Air fit", the three pieces, 10%; use the same % as your automatic discount), downsell min price $100, downsell piece (Test Pattern Tee) and entry item (sticker pack), low-stock threshold (6), exit offer on/off and copy (the exit offer shows on the bag page only).
- Product section: express checkout button on/off. "Complete the fit" comes from each product's `custom.pairs`.

### Automatic discounts to create (Discounts > Create discount), so checkout matches the bar
| Discount | Type | Setup |
|---|---|---|
| Free shipping over $100 | Shipping rate (Settings > Shipping) | Free shipping rate with a $100 minimum order price, next to Standard $8 under $100 (a free-shipping discount works too) |
| Sticker pack gift | Buy X Get Y, automatic | Customer spends $175 on everything but the sticker pack, gets 1 Station Sticker Pack at 100% off, 1 use per order (the theme adds and removes the line; the discount makes it $0). Not "amount off products": its minimum would be measured on the $8 pack alone |
| 10% over $300 | Amount off order, automatic | 10%, minimum purchase $300 |
| The Dead Air fit | Amount off products, automatic | 10% off hoodie, cargo and beanie with a minimum of 3 of those items (exact "all three" needs a bundles app or a Functions discount); don't combine with the 10% order discount |

Shop Pay Installments shows only when Shop Pay Installments is on (Settings > Payments). Express buttons appear for whichever wallets are enabled.

## 5. Content
- Menus: `main-menu` (Drop 07, Shop, Lookbook, Archive, The 313) and `footer`. Pick `main-menu` in the Header section (and optionally a 4:5 drop thumbnail for the phone menu).
- Pages: "The 313" (template `page.the-313`: the radio map with the six stations, photo plates, the drop log, credits and shipping, all as blocks; set its Lookbook page so the stations tune the dial), "Lookbook" (template `page.lookbook`: the dial plus the contact sheet frames), "Get the text" (template `page.notify`).
- Blog: "Archive", one article per past drop with the two metafields. The archive page is a sell-out log: the red bar is scaled to the slowest sell-out, the article image (the piece, cut out on a dark ground: `arc-0N-800.webp` in the storefront build) shows on hover, and the excerpt is "what we changed after".
- Home > Lookbook dial: upload the six photos (or keep the bundled `lb-*.webp` art), pick the hotspot products.
- Home > Drop hero: pick up to three 16:9 photos as "channels" (bundled fallbacks: `lb-2-1200.webp`, `lb-4-1200.webp`, `lb-3-1200.webp`) and a 4:5 phone image (fallback `lb-2-tall-800.webp`). The broadcast shader runs on whatever you pick.
- Product photos: the first image is the studio shot (the garment cut out on the bone ground, from `tools/cutouts.mjs`), the second the worn shot; the cards wipe from one to the other.
- Home > Lookbook dial: each station has a phone crop (left to right) and a wide-screen crop (top to bottom; 100 keeps the bottom of the frame).
- Archive blog posts: give each article an image (the piece from that drop); the archive strip and blog list show it.

## 6. Before the drop
- Settings > Checkout: keep guest checkout on, phone number optional.
- The notify form creates customers tagged `drop-notify,drop-07`. Point a Shopify Flow or SMS app at that tag for the 11:55 ET text.
- "Limit 2 per customer" is enforced in the theme cart. For a hard limit at checkout add a Checkout Rules / Functions app (needs Shopify Plus or an app).
