#!/usr/bin/env python3
"""Clear the sample content the Signal Loss theme ships with, before the store goes live.

The theme is set up as a showcase: its templates carry sample reviews, ratings and review counts, Bestseller badges
and other sample proof, and tools/shopify_setup.py writes sample data into the store. A real store should open
without any of it. This script lists it, writes a cleaned copy of the theme, and can clear the store data too.

  python3 tools/clear_sample_content.py                                   # dry run: print what would be removed
  python3 tools/clear_sample_content.py --apply                           # write the cleaned theme to build/theme-clean/
  python3 tools/clear_sample_content.py --apply --store your-shop.myshopify.com   # ...and clear the sample store data
  python3 tools/clear_sample_content.py --push --store your-shop.myshopify.com    # ...and push the cleaned templates
                                                                          # to the live theme (or --theme <id>)

Needs Python 3.9+ and the Shopify CLI (set SHOPIFY_CLI if `shopify` isn't on your PATH); run
`shopify store auth -s your-shop.myshopify.com` once before using --store. theme/ itself is never modified, and
sections are hidden rather than deleted, so anything removed can be switched back on in the theme editor.
"""

THEME_NAME = "Signal Loss"

# (template, section, action, argument, what it is). Actions: disable (hide the section), remove_blocks (block type),
# set (section settings), block_set ((block type, settings)).
TEMPLATE_OPS = []
NO_TEMPLATE_NOTE = "The templates hold no sample proof: the sample fit notes and the fit split live in store data (below)."

# (action, argument, what it is). Actions: remove_tags ([tags]), delete_metafields ((namespace, [keys])),
# page_body ((handle, new body html)). The brand's fit note and the model's size (custom.fit_note, custom.model_*)
# are real product information and stay.
STORE_OPS = [
    ("delete_metafields", ("custom", ["reviews", "fit_true", "fit_small", "fit_large", "fit_reviews"]),
     "sample customer fit notes and the fit split (78% of 58 notes) tools/shopify_setup.py writes"),
]


# ---------------------------------------------------------------------------------------------------------------
# Everything below is the same in every theme repo; the lists above say what is sample content in this one.

import argparse, copy, json, os, re, shutil, subprocess, sys, tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
THEME = os.path.join(ROOT, "theme")
CLI = os.environ.get("SHOPIFY_CLI", "shopify")  # path to the Shopify CLI
ENV = dict(os.environ, CI="1")

GQL_PRODUCTS_WITH_TAG = """query ProductsWithTag($q: String!, $after: String) {
  products(first: 100, query: $q, after: $after) { nodes { id handle tags } pageInfo { hasNextPage endCursor } } }"""
GQL_TAGS_REMOVE = """mutation RemoveTags($id: ID!, $tags: [String!]!) {
  tagsRemove(id: $id, tags: $tags) { node { id } userErrors { field message } } }"""
GQL_PRODUCT_METAFIELDS = """query ProductMetafields($ns: String!, $after: String) {
  products(first: 100, after: $after) { nodes { id handle metafields(namespace: $ns, first: 50) { nodes { key } } }
    pageInfo { hasNextPage endCursor } } }"""
GQL_METAFIELDS_DELETE = """mutation DeleteMetafields($metafields: [MetafieldIdentifierInput!]!) {
  metafieldsDelete(metafields: $metafields) { deletedMetafields { key namespace ownerId } userErrors { field message } } }"""
GQL_PAGE = """query PageByHandle($q: String!) { pages(first: 5, query: $q) { nodes { id handle body } } }"""
GQL_PAGE_UPDATE = """mutation UpdatePage($id: ID!, $page: PageUpdateInput!) {
  pageUpdate(id: $id, page: $page) { page { id handle } userErrors { field message } } }"""


# ---------- template JSON ----------

def read_json(path):
    text = open(path, encoding="utf-8").read()
    text = re.sub(r"^\s*/\*.*?\*/", "", text, flags=re.S)  # the header comment Shopify adds to edited templates
    return json.loads(text)


def short(text, n=70):
    text = re.sub(r"<[^>]+>", "", str(text)).strip()
    return text if len(text) <= n else text[: n - 1] + "…"


def block_summary(block):
    s = block.get("settings", {})
    who = s.get("name") or s.get("author") or s.get("title") or ""
    what = s.get("quote") or s.get("text") or s.get("body") or s.get("value") or s.get("label") or ""
    return " · ".join(x for x in (short(who, 30), short(what)) if x) or block.get("type", "block")


def apply_template_op(data, op):
    """Apply one TEMPLATE_OPS entry to a parsed template. Returns lines describing what it removed or changed."""
    template, section_key, action, arg, why = op
    section = data.get("sections", {}).get(section_key)
    if section is None:
        return [f"  - section '{section_key}' not found, skipped"]
    out = []
    if action == "disable":
        if section.get("disabled"):
            return [f"  - '{section_key}' is already hidden"]
        section["disabled"] = True
        out.append(f"  - hide section '{section_key}' ({section['type']}): {why}")
        for b in section.get("blocks", {}).values():
            out.append(f"      {block_summary(b)}")
    elif action == "remove_blocks":
        blocks = section.get("blocks", {})
        gone = [k for k, b in blocks.items() if b.get("type") == arg]
        for k in gone:
            out.append(f"  - remove {arg} block from '{section_key}': {block_summary(blocks[k])}")
            del blocks[k]
        section["block_order"] = [k for k in section.get("block_order", []) if k not in gone]
        if not gone:
            out.append(f"  - no {arg} blocks left in '{section_key}'")
    elif action == "set":
        settings = section.setdefault("settings", {})
        for key, value in arg.items():
            if settings.get(key, None) == value:
                continue
            was = settings.get(key, "(theme default)")
            settings[key] = value
            out.append(f"  - '{section_key}' {key}: {short(was)!r} -> {short(value)!r}  ({why})")
    elif action == "block_set":
        block_type, values = arg
        for b in section.get("blocks", {}).values():
            if b.get("type") != block_type:
                continue
            settings = b.setdefault("settings", {})
            for key, value in values.items():
                if settings.get(key, None) == value:
                    continue
                was = settings.get(key, "(theme default)")
                settings[key] = value
                out.append(f"  - '{section_key}' {block_type} block {key}: {short(was)!r} -> {short(value)!r}  ({why})")
    else:
        raise ValueError(action)
    return out


def clean_templates(src, dst=None):
    """Run TEMPLATE_OPS against the templates under src. With dst, write the cleaned theme there.
    Returns (report lines, changed template paths)."""
    lines, changed, cache = [], [], {}
    for op in TEMPLATE_OPS:
        path = op[0]
        if path not in cache:
            cache[path] = read_json(os.path.join(src, path))
        before = copy.deepcopy(cache[path])
        result = apply_template_op(cache[path], op)
        if f"{path}:" not in lines:
            lines.append(f"{path}:")
        lines += result
        if cache[path] != before and path not in changed:
            changed.append(path)
    if dst:
        if os.path.exists(dst):
            shutil.rmtree(dst)
        shutil.copytree(src, dst, ignore=shutil.ignore_patterns(".DS_Store"))
        for path in changed:
            with open(os.path.join(dst, path), "w", encoding="utf-8") as f:
                json.dump(cache[path], f, indent=2, ensure_ascii=False)
                f.write("\n")
    return lines, changed


# ---------- store data (Admin GraphQL through `shopify store execute`) ----------

def gql(store, query, variables=None, mutate=False):
    args = [CLI, "store", "execute", "-s", store, "--no-input", "-j", "-q", query]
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
    start = text.find("\n{\n")
    body = text[start + 1:] if start >= 0 else text[text.find("{"):]
    try:
        data = json.loads(body)
    except Exception:
        sys.exit(f"Shopify CLI output was not JSON (is `{CLI} store auth -s {store}` done?):\n{out.stdout[-1500:]}\n{out.stderr[-1500:]}")
    if data.get("errors"):
        sys.exit("GraphQL errors: " + json.dumps(data["errors"])[:1500])
    return data.get("data") or {}


def pages_of(store, query, variables, key):
    after = None
    while True:
        conn = gql(store, query, dict(variables, after=after))[key]
        yield from conn["nodes"]
        if not conn["pageInfo"]["hasNextPage"]:
            return
        after = conn["pageInfo"]["endCursor"]


def store_op(store, op, apply):
    action, arg, why = op
    lines = []
    if action == "remove_tags":
        for tag in arg:
            for p in pages_of(store, GQL_PRODUCTS_WITH_TAG, {"q": f"tag:'{tag}'"}, "products"):
                if tag.lower() not in (t.lower() for t in p["tags"]):
                    continue
                lines.append(f"  - remove tag {tag!r} from {p['handle']}  ({why})")
                if apply:
                    r = gql(store, GQL_TAGS_REMOVE, {"id": p["id"], "tags": [tag]}, mutate=True)["tagsRemove"]
                    if r["userErrors"]:
                        lines.append(f"      ! {r['userErrors']}")
    elif action == "delete_metafields":
        namespace, keys = arg
        doomed = []
        for p in pages_of(store, GQL_PRODUCT_METAFIELDS, {"ns": namespace}, "products"):
            have = [m["key"] for m in p["metafields"]["nodes"] if m["key"] in keys]
            if have:
                lines.append(f"  - delete {', '.join(namespace + '.' + k for k in have)} on {p['handle']}  ({why})")
                doomed += [{"ownerId": p["id"], "namespace": namespace, "key": k} for k in have]
        if apply:
            for i in range(0, len(doomed), 25):
                r = gql(store, GQL_METAFIELDS_DELETE, {"metafields": doomed[i:i + 25]}, mutate=True)["metafieldsDelete"]
                if r["userErrors"]:
                    lines.append(f"      ! {r['userErrors']}")
    elif action == "page_body":
        handle, body = arg
        page = next((p for p in gql(store, GQL_PAGE, {"q": f"handle:{handle}"})["pages"]["nodes"] if p["handle"] == handle), None)
        if page is None:
            lines.append(f"  - page {handle!r} not found, skipped")
        elif page["body"].strip() == body.strip():
            lines.append(f"  - page {handle!r} already has the plain copy")
        else:
            lines.append(f"  - page {handle!r} body: {short(page['body'])!r} -> {short(body)!r}  ({why})")
            if apply:
                r = gql(store, GQL_PAGE_UPDATE, {"id": page["id"], "page": {"body": body}}, mutate=True)["pageUpdate"]
                if r["userErrors"]:
                    lines.append(f"      ! {r['userErrors']}")
    else:
        raise ValueError(action)
    return lines


# ---------- command line ----------

def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--apply", action="store_true", help="write the cleaned theme (and, with --store, change the store data)")
    ap.add_argument("--store", help="store domain, e.g. your-shop.myshopify.com: also clear the sample store data")
    ap.add_argument("--push", action="store_true", help="push the cleaned templates to the store (implies --apply; needs --store)")
    ap.add_argument("--theme", help="theme id to push to (default: the live theme)")
    ap.add_argument("--out", default=os.path.join(ROOT, "build", "theme-clean"), help="where the cleaned copy of the theme goes")
    ap.add_argument("--src", default=THEME, help="theme folder to read (default: theme/)")
    a = ap.parse_args()
    if a.push:
        a.apply = True
        if not a.store:
            ap.error("--push needs --store")

    mode = "Removing" if a.apply else "Dry run. Would remove"
    print(f"{mode} the sample content from the {THEME_NAME} theme templates ({os.path.relpath(a.src, os.getcwd())}):")
    lines, changed = clean_templates(a.src, a.out if a.apply else None)
    print("\n".join(lines) if lines else "  (nothing in the templates)")
    if not TEMPLATE_OPS:
        print(f"  {NO_TEMPLATE_NOTE}")
    if a.apply:
        print(f"\nCleaned theme written to {a.out} ({len(changed)} template(s) changed). theme/ itself is untouched.")

    if a.store:
        print(f"\n{'Clearing' if a.apply else 'Would clear'} the sample store data on {a.store}:")
        for op in STORE_OPS:
            print("\n".join(store_op(a.store, op, a.apply)) or "  (nothing to clear)")
    elif STORE_OPS:
        print("\nStore data (add --store <domain> to clear it too):")
        for action, arg, why in STORE_OPS:
            print(f"  - {why}")

    if a.push and changed:
        cmd = [CLI, "theme", "push", "--path", a.out, "--store", a.store, "--allow-live"]
        cmd += ["--theme", a.theme] if a.theme else ["--live"]
        for path in changed:
            cmd += ["--only", path]
        print("\n$ " + " ".join(cmd))
        sys.exit(subprocess.run(cmd, env=ENV).returncode)
    if not a.apply:
        print("\nNothing was changed. Run again with --apply (and --store <domain> / --push) to do it.")
    elif not a.push and changed:
        print(f"\nNext: push it with --push --store <domain>, or `{CLI} theme push --path {a.out}`.")


if __name__ == "__main__":
    main()
