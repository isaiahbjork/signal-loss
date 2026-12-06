#!/usr/bin/env python3
"""Set up the signal-loss-demo dev store from products.csv + data/catalog.json via `shopify store execute`.

Idempotent-ish: metafield definitions that exist are skipped, products are upserted by handle (productSet),
pages / blog articles / collections / discounts are created once.
Run: python3 tools/shopify_setup.py [step ...]
steps: defs products refs publish collection pages blog menus discounts shipping theme
"""
import csv, json, os, subprocess, sys, tempfile
from collections import OrderedDict

STORE = "signal-loss-demo.myshopify.com"
THEME_ID = "gid://shopify/OnlineStoreTheme/195004661944"
CLI = "/private/tmp/claude-501/s/502935494231/scratchpad/shopcli/node_modules/.bin/shopify"
ENV = dict(os.environ, PATH="/Users/zay/.nvm/versions/node/v22.23.5/bin:" + os.environ["PATH"], CI="1")
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
IMG = "https://isaiahbjork.github.io/signal-loss/img/"
CAT = json.load(open(os.path.join(HERE, "data", "catalog.json"), encoding="utf-8"))
DROP_COLLECTION = "drop-07-dead-air"


def gql(query, variables=None, mutate=False):
    args = [CLI, "store", "execute", "-s", STORE, "--no-input", "-j", "-q", query]
    tmp = None
    if variables is not None:
        tmp = tempfile.NamedTemporaryFile("w", suffix=".json", delete=False)
        json.dump(variables, tmp)
        tmp.close()
        args += ["--variable-file", tmp.name]
    if mutate:
        args.append("--allow-mutations")
    out = subprocess.run(args, capture_output=True, text=True, env=ENV)
    if tmp:
        os.unlink(tmp.name)
    text = out.stdout
    start = text.find('\n{\n')
    body = text[start + 1:] if start >= 0 else text[text.find('{'):]
    try:
        data = json.loads(body)
    except Exception:
        sys.exit(f"bad output:\n{out.stdout[-2000:]}\n{out.stderr[-2000:]}")
    if data.get("errors"):
        print("GRAPHQL ERRORS:", json.dumps(data["errors"])[:1500])
    return data.get("data") or {}


NS = "custom"
MF = OrderedDict([
    ("drop_units", ("Drop units", "number_integer")),
    ("fit_true", ("Fit true to size %", "number_integer")),
    ("fit_small", ("Fit small %", "number_integer")),
    ("fit_large", ("Fit large %", "number_integer")),
    ("fit_reviews", ("Fit reviews", "number_integer")),
    ("fit_note", ("Fit note", "single_line_text_field")),
    ("model_name", ("Model name", "single_line_text_field")),
    ("model_height", ("Model height", "single_line_text_field")),
    ("model_size", ("Model size", "single_line_text_field")),
    ("size_chart", ("Size chart", "json")),
    ("reviews", ("Reviews", "json")),
    ("pairs", ("Complete the fit", "list.product_reference")),
    ("post_add", ("After add, suggest", "product_reference")),
])
CSV_COL = {k: v[0] for k, v in MF.items()}
CSV_COL["pairs"] = "Complete the fit"
CSV_COL["post_add"] = "After add, suggest"
ARTICLE_MF = OrderedDict([
    ("drop_number", ("Drop number", "single_line_text_field")),
    ("sold_out_in", ("Sold out in", "single_line_text_field")),
])


def step_defs():
    m = """mutation($d: MetafieldDefinitionInput!){ metafieldDefinitionCreate(definition:$d){
        createdDefinition { key } userErrors { field message code } } }"""
    for owner, defs in (("PRODUCT", MF), ("ARTICLE", ARTICLE_MF)):
        have = gql('query($o: MetafieldOwnerType!){ metafieldDefinitions(first:50, ownerType:$o, namespace:"custom"){ nodes { key } } }',
                   {"o": owner})
        have = {n["key"] for n in have["metafieldDefinitions"]["nodes"]}
        for key, (name, typ) in defs.items():
            if key in have:
                continue
            r = gql(m, {"d": {"name": name, "namespace": NS, "key": key, "type": typ, "ownerType": owner,
                              "access": {"storefront": "PUBLIC_READ"}}}, mutate=True)
            print("def", owner, key, r["metafieldDefinitionCreate"]["userErrors"] or "ok")


def location_id():
    return gql('{ locations(first:1){ nodes { id name } } }')["locations"]["nodes"][0]["id"]


def read_products():
    rows = list(csv.DictReader(open(os.path.join(HERE, "products.csv"), encoding="utf-8")))
    prods = OrderedDict()
    for r in rows:
        h = r["Handle"]
        if h not in prods:
            prods[h] = {"head": r, "variants": [], "images": []}
        p = prods[h]
        if r["Option1 Value"]:
            p["variants"].append(r)
        if r["Image Src"]:
            p["images"].append((int(r["Image Position"] or 99), r["Image Src"], r["Image Alt Text"]))
    return prods


def col(r0, key):
    for k, v in r0.items():
        if k.endswith(f"(product.metafields.custom.{key})"):
            return (v or "").strip()
    return ""


def step_products():
    loc = location_id()
    m = """mutation($input: ProductSetInput!){ productSet(synchronous:true, input:$input){
        product { id handle } userErrors { field message code } } }"""
    for h, p in read_products().items():
        r0 = p["head"]
        opt = r0["Option1 Name"] or "Title"
        values = [v["Option1 Value"] for v in p["variants"]]
        if values == ["Default Title"]:
            opt, values = "Title", ["Default Title"]
        variants = []
        for v in p["variants"]:
            vi = {
                "optionValues": [{"optionName": opt, "name": v["Option1 Value"]}],
                "price": v["Variant Price"],
                "sku": v["Variant SKU"] or None,
                "inventoryPolicy": "CONTINUE" if v["Variant Inventory Policy"] == "continue" else "DENY",
                "taxable": v["Variant Taxable"].upper() != "FALSE",
                "inventoryItem": {"tracked": v["Variant Inventory Tracker"] == "shopify",
                                  "requiresShipping": v["Variant Requires Shipping"].upper() != "FALSE",
                                  **({"measurement": {"weight": {"value": float(v["Variant Grams"]), "unit": "GRAMS"}}}
                                     if v["Variant Grams"] else {})},
            }
            if v["Variant Inventory Tracker"] == "shopify" and v["Variant Inventory Qty"] != "":
                vi["inventoryQuantities"] = [{"locationId": loc, "name": "available",
                                              "quantity": int(v["Variant Inventory Qty"])}]
            variants.append(vi)
        mfs = []
        for key, (name, typ) in MF.items():
            if typ.endswith("product_reference"):
                continue  # second pass (refs), once every product exists
            val = col(r0, key)
            if val:
                mfs.append({"namespace": NS, "key": key, "type": typ, "value": val})
        files = [{"originalSource": src, "alt": alt, "contentType": "IMAGE"}
                 for _, src, alt in sorted(p["images"])]
        inp = {
            "handle": h, "title": r0["Title"], "descriptionHtml": r0["Body (HTML)"], "vendor": r0["Vendor"],
            "productType": r0["Type"], "tags": [t.strip() for t in r0["Tags"].split(",") if t.strip()],
            "status": (r0["Status"] or "active").upper(),
            "productOptions": [{"name": opt, "values": [{"name": x} for x in values]}],
            "variants": variants, "metafields": mfs, "files": files,
        }
        existing = gql('query($h:String!){ productByHandle(handle:$h){ id } }', {"h": h}).get("productByHandle")
        if existing:
            inp["id"] = existing["id"]
            inp.pop("files")  # don't duplicate media on re-runs
        r = gql(m, {"input": inp}, mutate=True)
        res = r.get("productSet") or {}
        print("product", h, res.get("userErrors") or (res.get("product") or {}).get("id"))


def handles():
    return {p["handle"]: p["id"] for p in gql('{ products(first:50){ nodes { id handle } } }')["products"]["nodes"]}


def step_refs():
    """custom.pairs (Complete the fit) from the CSV, custom.post_add from the catalog (CSV has the beanie's only)."""
    ids = handles()
    post_add = {k: v for k, v in CAT["postAdd"].items() if k != "default"}
    mfs = []
    for h, p in read_products().items():
        pairs = [x.strip() for x in col(p["head"], "pairs").split(",") if x.strip()]
        if pairs:
            mfs.append({"ownerId": ids[h], "namespace": NS, "key": "pairs", "type": "list.product_reference",
                        "value": json.dumps([ids[x] for x in pairs])})
        pa = col(p["head"], "post_add") or post_add.get(h)
        if pa:
            mfs.append({"ownerId": ids[h], "namespace": NS, "key": "post_add", "type": "product_reference",
                        "value": ids[pa]})
    m = """mutation($m:[MetafieldsSetInput!]!){ metafieldsSet(metafields:$m){ metafields { key } userErrors { field message } } }"""
    for i in range(0, len(mfs), 25):
        r = gql(m, {"m": mfs[i:i + 25]}, mutate=True)
        print("refs", len(mfs[i:i + 25]), r["metafieldsSet"]["userErrors"] or "ok")


def online_store():
    pubs = gql('{ publications(first:20){ nodes { id name } } }')["publications"]["nodes"]
    return [p["id"] for p in pubs if p["name"] == "Online Store"]


def publish(gid):
    r = gql("""mutation($id:ID!, $input:[PublicationInput!]!){ publishablePublish(id:$id, input:$input){
        userErrors { field message } } }""", {"id": gid, "input": [{"publicationId": x} for x in online_store()]}, mutate=True)
    return r["publishablePublish"]["userErrors"] or "ok"


def step_publish():
    for h, gid in handles().items():
        print("publish", h, publish(gid))


def step_collection():
    have = {c["handle"]: c["id"] for c in gql('{ collections(first:50){ nodes { id handle } } }')["collections"]["nodes"]}
    ids = handles()
    m = """mutation($c: CollectionInput!){ collectionCreate(input:$c){ collection { id handle } userErrors { field message } } }"""
    if DROP_COLLECTION not in have:
        drop = [ids[p["handle"]] for p in CAT["products"]]
        r = gql(m, {"c": {"title": "Drop 07 / Dead Air", "handle": DROP_COLLECTION, "sortOrder": "MANUAL", "products": drop,
                          "descriptionHtml": f"<p>{CAT['drop']['blurb']}</p>"}}, mutate=True)
        res = r["collectionCreate"]
        print("collection", DROP_COLLECTION, res["userErrors"] or res["collection"])
        if res["collection"]:
            print("collection publish", publish(res["collection"]["id"]))
    else:
        print("collection", DROP_COLLECTION, "exists")
    if "add-ons" not in have:
        add = [ids[a["handle"]] for a in CAT["addons"]]
        r = gql(m, {"c": {"title": "Add-ons", "handle": "add-ons", "sortOrder": "MANUAL", "products": add,
                          "descriptionHtml": "<p>Socks, the tote and the sticker pack. Not numbered, not part of the drop count.</p>"}},
                mutate=True)
        res = r["collectionCreate"]
        print("collection add-ons", res["userErrors"] or res["collection"])
        if res["collection"]:
            print("collection publish", publish(res["collection"]["id"]))
    # what counts toward the gift tier: everything but the sticker pack itself (used by the BXGY discount, unpublished)
    if "counts-toward-rewards" not in have:
        r = gql(m, {"c": {"title": "Counts toward rewards", "handle": "counts-toward-rewards",
                          "descriptionHtml": "<p>Everything except the sticker pack. Used by the free sticker pack discount; not published.</p>",
                          "ruleSet": {"appliedDisjunctively": False, "rules": [
                              {"column": "TYPE", "relation": "NOT_EQUALS", "condition": "Stickers"}]}}}, mutate=True)
        print("collection counts-toward-rewards", r["collectionCreate"]["userErrors"] or "ok")


RAFFLE_HTML = """<h2 class="h-md">The XXL raffle</h2>
<p>We cut 8 XXL Dead Air hoodies. Instead of letting the fastest browser win them, they go by raffle to people on the list (text or email) who wear an XXL. Entries close Thu Dec 10, 6:00 PM ET; winners get a private checkout link that holds for 24 hours.</p>"""


def step_pages():
    have = {p["handle"] for p in gql('{ pages(first:50){ nodes { handle } } }')["pages"]["nodes"]}
    m = """mutation($page: PageCreateInput!){ pageCreate(page:$page){ page { id handle } userErrors { field message } } }"""
    pages = [
        ("the-313", "The 313", "the-313", "<p>Who makes Signal Loss, where the drop was shot, how a drop works.</p>"),
        ("lookbook", "Lookbook", "lookbook", ""),
        ("get-the-text", "Get the text", "notify", RAFFLE_HTML),
    ]
    for handle, title, suffix, body in pages:
        if handle in have:
            print("page", handle, "exists")
            continue
        page = {"title": title, "handle": handle, "body": body, "isPublished": True, "templateSuffix": suffix}
        r = gql(m, {"page": page}, mutate=True)
        print("page", handle, r["pageCreate"]["userErrors"] or "ok")


def step_blog():
    blogs = {b["handle"]: b["id"] for b in gql('{ blogs(first:10){ nodes { id handle } } }')["blogs"]["nodes"]}
    if "archive" not in blogs:
        r = gql("""mutation($b: BlogCreateInput!){ blogCreate(blog:$b){ blog { id handle } userErrors { field message } } }""",
                {"b": {"title": "Archive", "handle": "archive", "commentPolicy": "CLOSED"}}, mutate=True)
        print("blog", r["blogCreate"]["userErrors"] or r["blogCreate"]["blog"])
        blogs["archive"] = r["blogCreate"]["blog"]["id"]
    have = {a["handle"] for a in gql('{ articles(first:50){ nodes { handle } } }')["articles"]["nodes"]}
    m = """mutation($a: ArticleCreateInput!){ articleCreate(article:$a){ article { id handle } userErrors { field message code } } }"""
    for d in reversed(CAT["archive"]):  # oldest first, so the newest is first in the blog
        handle = f"drop-{d['number']}-{d['title'].lower().replace(' ', '-')}"
        if handle in have:
            print("article", handle, "exists")
            continue
        a = {
            "blogId": blogs["archive"], "title": d["title"], "handle": handle,
            "author": {"name": "Signal Loss"},
            "body": f"<p>Drop {d['number']} “{d['title']}”. {d['units']} numbered units, sold out in {d['soldOutIn']}.</p><p><b>What we changed after:</b> {d['note']}</p>",
            "summary": f"<p>{d['note']}</p>",
            "isPublished": True, "publishDate": f"{d['date']}T17:00:00Z",
            "image": {"url": f"{IMG}arc-{d['number']}-800.webp", "altText": f"Drop {d['number']} {d['title']}, the piece"},
            "metafields": [
                {"namespace": NS, "key": "drop_number", "type": "single_line_text_field", "value": d["number"]},
                {"namespace": NS, "key": "sold_out_in", "type": "single_line_text_field", "value": d["soldOutIn"]},
            ],
        }
        r = gql(m, {"a": a}, mutate=True)
        print("article", handle, r["articleCreate"]["userErrors"] or "ok")


def step_menus():
    menus = {m["handle"]: m for m in gql('{ menus(first:20){ nodes { id handle title } } }')["menus"]["nodes"]}
    pages = {p["handle"]: p["id"] for p in gql('{ pages(first:50){ nodes { id handle } } }')["pages"]["nodes"]}
    colls = {c["handle"]: c["id"] for c in gql('{ collections(first:50){ nodes { id handle } } }')["collections"]["nodes"]}
    blogs = {b["handle"]: b["id"] for b in gql('{ blogs(first:10){ nodes { id handle } } }')["blogs"]["nodes"]}

    def http(title, url):
        return {"title": title, "type": "HTTP", "url": url}

    pg = lambda t, h: {"title": t, "type": "PAGE", "resourceId": pages[h]}
    drop = {"title": "Shop", "type": "COLLECTION", "resourceId": colls[DROP_COLLECTION]}
    archive = {"title": "Archive", "type": "BLOG", "resourceId": blogs["archive"]}
    main = [{"title": "Drop 07", "type": "FRONTPAGE", "url": "/"}, drop, pg("Lookbook", "lookbook"), archive,
            pg("The 313", "the-313")]
    fshop = [dict(drop, title="Drop 07"), {"title": "Add-ons", "type": "COLLECTION", "resourceId": colls["add-ons"]},
             archive, pg("Lookbook", "lookbook"), http("Bag", "/cart")]
    fhelp = [http("Shipping & returns", "/pages/the-313#shipping"), pg("Raffle & notify", "get-the-text"),
             pg("The 313", "the-313"), http("Search", "/search")]
    upd = """mutation($id:ID!, $title:String!, $items:[MenuItemUpdateInput!]!){ menuUpdate(id:$id, title:$title, items:$items){
        menu { handle } userErrors { field message } } }"""
    cre = """mutation($title:String!, $handle:String!, $items:[MenuItemCreateInput!]!){ menuCreate(title:$title, handle:$handle, items:$items){
        menu { handle } userErrors { field message } } }"""
    for handle, title, items in (("main-menu", "Main menu", main), ("footer", "Shop", fshop), ("footer-help", "Help", fhelp)):
        if handle in menus:
            r = gql(upd, {"id": menus[handle]["id"], "title": title, "items": items}, mutate=True)
            print("menu", handle, r["menuUpdate"]["userErrors"] or "updated")
        else:
            r = gql(cre, {"title": title, "handle": handle, "items": items}, mutate=True)
            print("menu", handle, r["menuCreate"]["userErrors"] or "created")


def step_discounts():
    have = {n["discount"]["title"] for n in
            gql('{ discountNodes(first:50){ nodes { discount { ... on DiscountAutomaticBasic { title } ... on DiscountCodeBasic { title } ... on DiscountAutomaticBxgy { title } ... on DiscountCodeBxgy { title } } } } }')
            ["discountNodes"]["nodes"] if n.get("discount")}
    ids = handles()
    colls = {c["handle"]: c["id"] for c in gql('{ collections(first:50){ nodes { id handle } } }')["collections"]["nodes"]}
    stickers = ids["station-sticker-pack"]
    start = "2026-12-01T00:00:00Z"
    auto = """mutation($d: DiscountAutomaticBasicInput!){ discountAutomaticBasicCreate(automaticBasicDiscount:$d){
        automaticDiscountNode { id } userErrors { field message } } }"""
    bxgy = """mutation($d: DiscountAutomaticBxgyInput!){ discountAutomaticBxgyCreate(automaticBxgyDiscount:$d){
        automaticDiscountNode { id } userErrors { field message } } }"""
    codebx = """mutation($d: DiscountCodeBxgyInput!){ discountCodeBxgyCreate(bxgyCodeDiscount:$d){
        codeDiscountNode { id } userErrors { field message } } }"""
    jobs = [
        # Reward tier 2: the sticker pack free at $175. Buy X Get Y, so the $175 is measured on what the customer buys
        # (an "amount off products" minimum would be measured on the $8 pack alone and never be met).
        # The theme adds/removes the _gift line itself; this makes it $0 at checkout.
        (bxgy, {"title": "Free sticker pack over $175", "startsAt": start, "usesPerOrderLimit": "1",
                "combinesWith": {"orderDiscounts": True, "productDiscounts": True, "shippingDiscounts": True},
                "customerBuys": {"value": {"amount": "175.00"}, "items": {"collections": {"add": [colls["counts-toward-rewards"]]}}},
                "customerGets": {"value": {"discountOnQuantity": {"quantity": "1", "effect": {"percentage": 1.0}}},
                                 "items": {"products": {"productsToAdd": [stickers]}}}}),
        # Reward tier 3: 10% off the bag at $300. Never on top of the set price (the bag says "best of the two").
        (auto, {"title": "10% off orders over $300", "startsAt": start,
                "combinesWith": {"orderDiscounts": False, "productDiscounts": True, "shippingDiscounts": True},
                "minimumRequirement": {"subtotal": {"greaterThanOrEqualToSubtotal": "300.00"}},
                "customerGets": {"value": {"percentage": 0.10}, "items": {"all": True}}}),
        # The set shown in the bag: 10% off hoodie + cargo + beanie. Native discounts can't say "all three", so it is
        # 10% off those three products once 3 of them are in the bag (a Functions app makes it exact).
        (auto, {"title": "The Dead Air fit (10% off the set)", "startsAt": start,
                "combinesWith": {"orderDiscounts": False, "productDiscounts": True, "shippingDiscounts": True},
                "minimumRequirement": {"quantity": {"greaterThanOrEqualToQuantity": "3"}},
                "customerGets": {"value": {"percentage": 0.10}, "items": {"products": {"productsToAdd": [
                    ids["dead-air-hoodie"], ids["carrier-wave-cargo"], ids["313-khz-beanie"]]}}}}),
        # The exit offer / text list promise: one sticker pack free on a first order with anything else in it
        (codebx, {"title": "TEXTLIST free sticker pack", "code": "TEXTLIST", "startsAt": start, "appliesOncePerCustomer": True,
                  "usesPerOrderLimit": "1", "context": {"all": "ALL"},
                  "combinesWith": {"orderDiscounts": True, "productDiscounts": True, "shippingDiscounts": True},
                  "customerBuys": {"value": {"quantity": "1"}, "items": {"collections": {"add": [colls["counts-toward-rewards"]]}}},
                  "customerGets": {"value": {"discountOnQuantity": {"quantity": "1", "effect": {"percentage": 1.0}}},
                                   "items": {"products": {"productsToAdd": [stickers]}}}}),
    ]
    keys = {id(auto): "discountAutomaticBasicCreate", id(bxgy): "discountAutomaticBxgyCreate", id(codebx): "discountCodeBxgyCreate"}
    for m, d in jobs:
        if d["title"] in have:
            print("discount", d["title"], "exists")
            continue
        r = gql(m, {"d": d}, mutate=True)
        print("discount", d["title"], (r.get(keys[id(m)]) or {}).get("userErrors") or "ok")


def step_shipping():
    """Shipping that matches the bag: Standard $8 under $100 (theme setting ship_flat), Free shipping at $100 (tier 1).
    The dev store shipped with a Standard rate that went free over $70; that whole method is replaced."""
    q = """{ deliveryProfiles(first:5){ nodes { id default profileLocationGroups { locationGroup { id }
        locationGroupZones(first:20){ nodes { zone { id name } methodDefinitions(first:20){ nodes { id name
        rateProvider { ... on DeliveryRateDefinition { price { amount } } }
        methodConditions { conditionCriteria { ... on MoneyV2 { amount } } } } } } } } } } }"""
    prof = [p for p in gql(q)["deliveryProfiles"]["nodes"] if p["default"]][0]
    groups, delete = [], []
    for g in prof["profileLocationGroups"]:
        zones = []
        for z in g["locationGroupZones"]["nodes"]:
            ms = z["methodDefinitions"]["nodes"]
            create = []
            std = [m for m in ms if m["name"] == "Standard"]
            if any(c["conditionCriteria"]["amount"] == "70.0" for m in std for c in m["methodConditions"]):
                delete += sorted({m["id"].split("?")[0] for m in std})
                std = []
            if not std:
                create.append({"name": "Standard", "description": "Flat rate under $100", "active": True,
                               "rateDefinition": {"price": {"amount": "8.00", "currencyCode": "USD"}},
                               "priceConditionsToCreate": [{"operator": "LESS_THAN_OR_EQUAL_TO",
                                                            "criteria": {"amount": "99.99", "currencyCode": "USD"}}]})
            if not any(m["name"] == "Free shipping" for m in ms):
                create.append({"name": "Free shipping", "description": "Orders of $100 or more", "active": True,
                               "rateDefinition": {"price": {"amount": "0.00", "currencyCode": "USD"}},
                               "priceConditionsToCreate": [{"operator": "GREATER_THAN_OR_EQUAL_TO",
                                                            "criteria": {"amount": "100.00", "currencyCode": "USD"}}]})
            if create:
                zones.append({"id": z["zone"]["id"], "methodDefinitionsToCreate": create})
        if zones:
            groups.append({"id": g["locationGroup"]["id"], "zonesToUpdate": zones})
    m = """mutation($id:ID!, $p: DeliveryProfileInput!){ deliveryProfileUpdate(id:$id, profile:$p){
        profile { id } userErrors { field message } } }"""
    if delete:
        print("shipping delete", gql(m, {"id": prof["id"], "p": {"methodDefinitionsToDelete": delete}}, mutate=True))
    if groups:
        print("shipping", gql(m, {"id": prof["id"], "p": {"locationGroupsToUpdate": groups}}, mutate=True))
    print("shipping ok")


def step_theme():
    r = gql("""mutation($id:ID!){ themePublish(id:$id){ theme { id name role } userErrors { field message } } }""",
            {"id": THEME_ID}, mutate=True)
    print("theme", r["themePublish"])


STEPS = OrderedDict([("defs", step_defs), ("products", step_products), ("refs", step_refs), ("publish", step_publish),
                     ("collection", step_collection), ("pages", step_pages), ("blog", step_blog), ("menus", step_menus),
                     ("discounts", step_discounts), ("shipping", step_shipping), ("theme", step_theme)])

if __name__ == "__main__":
    for s in (sys.argv[1:] or [k for k in STEPS if k != "theme"]):
        print(f"== {s}")
        STEPS[s]()
