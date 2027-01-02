#!/usr/bin/env python3
"""Generate one static page per published product from the published sheet.

    python3 tools/gen_products.py /path/to/repo [--limit N]

Writes <section>/<slug>/index.html for every published row, where section is
coffee | tea | machines | cups (the same mapping the sitemap uses) and slug is
the same slug the site builds for product.html?id=<slug>. Also rewrites
sitemap-products.xml to point at the static pages.

Standard library only. Idempotent: a page whose bytes have not changed is not
rewritten, so the Action only commits real changes.
"""
import csv, html, io, json, os, re, sys, unicodedata, urllib.request
from datetime import datetime, timezone

CSV_URL = ("https://docs.google.com/spreadsheets/d/e/"
           "2PACX-1vQBgluOmVFwE7Qlfn6FsM8Ztusuifr41fRccscoH0CFmyDtU899A--DfH8SiNsStsA-fC2Mss-QEiwV/pub?output=csv")
SITE = "https://fenjan.world/"
APP_V = "20270102m"          # one value for every page; bump it here and everywhere
UMAMI = '<script defer src="https://cloud.umami.is/script.js" data-website-id="abb61679-c801-4df5-96e0-13abff2b6723"></script>'
ICONS = ('<link rel="icon" href="/favicon.ico" sizes="32x32">\n'
         '<link rel="icon" href="/favicon.svg" type="image/svg+xml">\n'
         '<link rel="apple-touch-icon" href="/apple-touch-icon.png">\n'
         '<link rel="manifest" href="/site.webmanifest">\n')
SECTION_OF = {"coffee": "coffee", "tea": "tea", "matcha": "tea", "machines": "machines",
              "brewers": "machines", "brewing gear": "machines", "drinkware": "cups",
              "accessories": "cups", "syrups & flavors": "coffee"}
SECTION_LABEL = {"coffee": "Coffee", "tea": "Tea & matcha", "machines": "Machines", "cups": "Cups & tools"}
HIDDEN = re.compile(r"^(no|n|false|0|draft|hide|hidden)$", re.I)
SECTIONS = ["coffee", "tea", "machines", "cups"]


def slug(s):
    s = (s or "").lower()
    s = unicodedata.normalize("NFD", s)
    s = "".join(c for c in s if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")


def e(v):
    return html.escape(v or "", quote=True)


IMAGE_MAP = {}


def img_url(v):
    """Image URLs from the sheet sometimes say http://. Our pages are https,
    so a plain-http image is blocked as mixed content and renders as a broken
    icon. Ask every host for https instead. Then, if tools/mirror_images.py has
    already copied that photo onto our own host, use our copy: brand hosts
    block or throttle hotlinks from some networks and the photo then shows as
    a broken icon for the reader."""
    v = (v or "").strip()
    if v.startswith("http://"):
        v = "https://" + v[len("http://"):]
    return IMAGE_MAP.get(v, v)


IMG_FALLBACK = ("onerror=\"this.replaceWith(Object.assign(document.createElement('span'),"
                "{className:'ph',textContent:this.dataset.brand||this.alt}))\"")


def money(price, cur):
    price = (price or "").strip()
    if not price:
        return ""
    return ("%s %s" % (price, cur)).strip()


def row_slug(r):
    """The page id for a catalogue row: brand and name, exactly as the page is written."""
    brand = (r.get("Brand") or "").strip()
    name = (r.get("Item Name") or "").strip()
    return slug((brand + "-" + name) if brand else name)


def stub_page(pid, sec):
    """A small redirect page for an address that moved to another section."""
    to = "%s%s/%s/" % (SITE, sec, pid)
    return """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Moved \u2014 Fenjan World</title>
<meta name="robots" content="noindex,follow">
<link rel="canonical" href="%(to)s">
<meta http-equiv="refresh" content="0; url=%(to)s">
<script>location.replace("%(to)s");</script>
</head>
<body>
<p>This product has moved to <a href="%(to)s">%(to)s</a>.</p>
</body>
</html>""" % {"to": to}


def num(v):
    try:
        return round(float(re.sub(r"[^0-9.]", "", v or "")), 2)
    except Exception:
        return None


def load_rates(root):
    """The same rates.json the browser uses, EUR-based, so the two cannot disagree."""
    try:
        with open(os.path.join(root, "rates.json"), encoding="utf-8") as f:
            d = json.load(f)
        return (d.get("base") or "EUR"), (d.get("rates") or {})
    except Exception:
        return "EUR", {}


def to_eur(value, cur, base, rates):
    if value is None or not cur:
        return None
    if cur.upper() == base.upper():
        return value
    r = rates.get(cur.upper())
    if not isinstance(r, (int, float)) or r <= 0:
        return None
    return value / r


def eur_text(v):
    """Identical to eurText() in assets/app.js: the exact converted figure, two decimals."""
    if v is None:
        return ""
    return "\u20ac{:,.2f}".format(float(v))


def load_rows():
    with urllib.request.urlopen(CSV_URL, timeout=60) as r:
        text = r.read().decode("utf-8", "replace")
    rows = []
    for row in csv.DictReader(io.StringIO(text)):
        name = (row.get("Item Name") or "").strip()
        pub = (row.get("Published") or "").strip()
        if not name or HIDDEN.match(pub):
            continue
        rows.append(row)
    return rows


def build(row, pid, by_brand=None, by_sub=None, rates_base="EUR", rates=None):
    name = (row.get("Item Name") or "").strip()
    brand = (row.get("Brand") or "").strip()
    cat = (row.get("Category") or "").strip()
    sub = (row.get("Subcategory") or "").strip()
    desc = (row.get("Suitable Description") or "").strip()
    img = img_url(row.get("Image URL"))
    seller = (row.get("Seller Name") or "").strip()
    link = (row.get("Seller Link") or row.get("Original Website URL") or "").strip()
    price = (row.get("Seller Price") or "").strip()
    cur = (row.get("Currency") or "").strip()
    ref = (row.get("Reference Price") or "").strip()
    stock = (row.get("Stock Status") or "").strip()
    checked = (row.get("Date Checked") or "").strip()
    sec = SECTION_OF.get(cat.lower(), "coffee")
    s = pid
    url = "%s%s/%s/" % (SITE, sec, s)
    title = "%s — %s — Fenjan World" % (name, brand) if brand else "%s — Fenjan World" % name
    _p = num(price)
    _money = ("%s %s" % (price.strip(), cur.strip())).strip() if price else ""
    if _p is not None and cur.strip().upper() == "EUR":
        _money = "\u20ac%.2f" % _p
    _where = (" at %s" % seller.strip()) if seller.strip() else ""
    if desc:
        meta = desc[:155]
    elif _money:
        meta = "%s%s, %s%s. Checked price, seller link and stock on Fenjan World." % (
            (brand + " ") if brand else "", name, _money, _where)
    else:
        meta = "%s%s%s, with the seller link and where to buy it." % (
            (brand + " ") if brand else "", name, _where)

    offers = ""
    amount = num(price)
    availability = ""
    sl = stock.lower()
    if re.search(r"out of stock|sold out|unavailable|no longer", sl):
        availability = "https://schema.org/OutOfStock"
    elif re.search(r"^in stock|in-stock|available", sl):
        availability = "https://schema.org/InStock"
    if amount is not None and cur:
        offers = ('"offers": {"@type": "Offer", "price": "%s", "priceCurrency": "%s", %s"url": "%s"%s}, ') % (
            ("%.2f" % amount), e(cur.upper()[:3]),
            ('"availability": "%s", ' % availability) if availability else "",
            e(link or url),
            ((', "seller": {"@type": "Organization", "name": "%s"}' % e(seller)) if seller else ""))
    ld = ('{"@context": "https://schema.org", "@type": "Product", "name": "%s", "sku": "%s", '
          '"brand": {"@type": "Brand", "name": "%s"}, "url": "%s", %s'
          '"description": "%s"%s}') % (
        e(name), e(s), e(brand or "Fenjan"), url, offers, e(desc),
        (', "image": ["%s"]' % e(img)) if img else "")
    crumbs = ('{"@context":"https://schema.org","@type":"BreadcrumbList","itemListElement":['
              '{"@type":"ListItem","position":1,"name":"Home","item":"%s"},'
              '{"@type":"ListItem","position":2,"name":"%s","item":"%scategory.html?c=%s"},'
              '{"@type":"ListItem","position":3,"name":"%s","item":"%s"}]}') % (
        SITE, e(SECTION_LABEL[sec]), SITE, sec, e(name), url)

    related = []
    for r in (by_brand.get(brand.lower(), []) if brand else []):
        if r is not row and len(related) < 4:
            related.append(r)
    for r in (by_sub.get(sub.lower(), []) if sub else []):
        if r is not row and len(related) < 4 and r not in related:
            related.append(r)
    rel_html = "".join(
        '<a class="card" href="/%s/%s/"><div class="media">%s</div><div class="body">'
        '<span class="brand">%s</span><h3>%s</h3></div></a>' % (
            SECTION_OF.get((r.get("Category") or "").lower(), "coffee"), row_slug(r),
            ('<img src="%s" alt="%s" loading="lazy" %s data-brand="%s">' % (e(img_url(r.get("Image URL"))), e(r.get("Item Name")), IMG_FALLBACK, e((r.get("Brand") or "").strip())))
            if (r.get("Image URL") or "").strip() else '<span class="ph">%s</span>' % e((r.get("Brand") or "").strip()),
            e((r.get("Brand") or "").strip()), e((r.get("Item Name") or "").strip()))
        for r in related)

    eur = to_eur(amount, cur, rates_base, rates or {})
    price_line = eur_text(eur) if eur is not None else "Price at the seller"
    price_alt = " ".join(x for x in [("Checked %s" % e(checked)) if checked else "",
                                      ("at %s" % e(seller)) if seller else ""] if x)
    conv_note = ""
    if eur is not None and cur and cur.upper() != rates_base.upper():
        conv_note = '<p class="fine">Converted at today\u2019s rate. The seller charges in %s.</p>' % e(cur.upper())
    stock_badge = ""
    stock_note = ""
    sold_out = availability == "https://schema.org/OutOfStock"
    if availability == "https://schema.org/OutOfStock":
        stock_note = ('<p class="stock-note">Sold out at the shop. We keep the page up because it may come back, and the seller\u2019s own page is the one that knows when.</p>')
    elif availability == "https://schema.org/InStock":
        stock_badge = '<span class="flag flag--soft">In stock at the seller</span>'
    buy = ('<a class="%s" href="%s" rel="nofollow noopener" target="_blank">%s</a>' % (
        "btn btn--ghost" if sold_out else "btn btn--solid", e(link),
        ("Check at %s" if sold_out else "Go to %s") % e(seller or "the seller"))) if link else '<span class="muted">No seller link recorded yet.</span>'
    checked_line = ('<p class="fine">Price checked %s. Confirm with the seller before buying.</p>' % e(checked)) if checked else '<p class="fine">Confirm the price with the seller before buying.</p>'

    if not desc:
        bits = ["%s%s." % (name, (" by " + brand) if brand else "")]
        bits.append("Listed under %s." % (sub or cat or SECTION_LABEL[sec]))
        if eur is not None:
            bits.append("The seller lists it at %s." % eur_text(eur))
        else:
            bits.append("The seller lists the price on its own page.")
        desc = " ".join(bits)

    det = []
    if brand:
        det.append("<dt>Brand</dt><dd>%s</dd>" % e(brand))
    det.append("<dt>Category</dt><dd>%s%s</dd>" % (e(cat or SECTION_LABEL[sec]), (', ' + e(sub)) if sub else ''))
    if seller:
        det.append("<dt>Seller</dt><dd>%s</dd>" % e(seller))
    details_html = ('<dl class="details">%s</dl>' % "".join(det)) if det else ""

    return """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>%(title)s</title>
<meta name="description" content="%(meta)s">
<meta name="robots" content="index,follow">
<link rel="canonical" href="%(url)s">
<meta property="og:title" content="%(title)s">
<meta property="og:description" content="%(meta)s">
<meta property="og:type" content="product">
<meta property="og:url" content="%(url)s">
<meta property="og:image" content="https://fenjan.world/og-image.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Fenjan World">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="https://fenjan.world/og-image.png">
%(icons)s<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,400;0,600;1,400;1,600&family=Manrope:wght@400;500;600;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/assets/app.css?v=%(appv)s">
%(umami)s<script type="application/ld+json">%(ld)s</script>
<script type="application/ld+json">%(crumbs)s</script>
</head>
<body data-page="product">
<a class="skip" href="#main">Skip to content</a>
<header class="hdr"><div class="wrap hdr-in">
  <a class="brand" href="/">Fenjan <span>World</span></a>
  <nav class="nav" aria-label="Sections"><a href="/category.html?c=coffee">Coffee</a><a href="/category.html?c=tea">Tea &amp; matcha</a><a href="/category.html?c=machines">Machines</a><a href="/category.html?c=brewers">Brewers</a><a href="/category.html?c=cups">Cups &amp; tools</a><a href="/guides.html">Guides</a></nav>
</div></header>
<main id="main">
<section class="pdp-wrap"><div class="wrap">
  <nav class="crumbs"><a href="/">Home</a><span>/</span><a href="/category.html?c=%(sec)s">%(seclabel)s</a><span>/</span><span>%(name)s</span></nav>
  <div class="pdp">
    <div class="gallery"><div class="main">%(image)s</div></div>
    <div class="pinfo">
      %(brandline)s
      <h1>%(name)s</h1>
      <div class="price">%(price_line)s</div>
      <div class="price-alt price-alt--lg">%(price_alt)s</div>
      %(conv_note)s
      %(stock_badge)s
      %(stock_note)s
      <p class="pdp-actions">%(buy)s</p>
      %(checked_line)s
      <p class="fine">Fenjan World does not sell or ship anything. You buy from the seller, under their terms.</p>
    </div>
  </div>
  <div class="pdp-more">
    <h2>About this item</h2>
    <p class="desc">%(desc)s</p>
    <h2>Details</h2>
    %(details)s
  </div>
  %(related)s
</div></section>
</main>
<footer><div class="wrap f-bot">
  <span>Fenjan World is part of Ceratonia Siliqua Group EOOD, UIC 204337419, Sofia, Bulgaria. <a href="/legal.html">Legal notice and privacy</a> &middot; <a href="/about/">About</a>.</span>
  <span>Prices are a snapshot; confirm with the seller.</span>
</div></footer>
</body>
</html>
""" % dict(title=e(title), meta=e(meta), url=url, icons=ICONS, umami=UMAMI, ld=ld, crumbs=crumbs,
           appv=APP_V, sec=sec, seclabel=e(SECTION_LABEL[sec]), name=e(name), brand=e(brand), desc=e(desc),
           brandline=('<a class="brandline" href="/brands.html">%s</a>' % e(brand)) if brand else '<span class="brandline">Fenjan</span>',
           cat=e(cat or SECTION_LABEL[sec]), subs=(', ' + e(sub)) if sub else '', seller=e(seller or 'not recorded'), details=details_html,
           image=('<img src="%s" alt="%s" width="900" height="900" loading="eager" decoding="async" %s data-brand="%s">' % (e(img), e(name), IMG_FALLBACK, e(brand or name))) if img else '<span class="ph">%s</span>' % e(brand or name),
           price_line=price_line, price_alt=price_alt, conv_note=conv_note, stock_badge=stock_badge, stock_note=stock_note, buy=buy, checked_line=checked_line,
           related=('<div class="pdp-more"><h2>More like this</h2><div class="grid">%s</div></div>' % rel_html) if rel_html else "")


def main():
    global IMAGE_MAP
    root = sys.argv[1] if len(sys.argv) > 1 else "."
    map_path = os.path.join(root, "image-map.json")
    if os.path.exists(map_path):
        try:
            IMAGE_MAP = json.load(open(map_path, encoding="utf-8"))
            print("image-map.json: %d mirrored images" % len(IMAGE_MAP))
        except Exception as exc:
            print("image-map.json: unreadable (%s)" % exc)
    limit = None
    if "--limit" in sys.argv:
        limit = int(sys.argv[sys.argv.index("--limit") + 1])
    rows = load_rows()
    if limit:
        rows = rows[:limit]
    seen = {}
    keep = set()
    urls = []
    catalog = []
    written = unchanged = 0
    rates_base, rates_map = load_rates(root)
    by_brand = {}
    by_sub = {}
    for row in rows:
        by_brand.setdefault((row.get("Brand") or "").strip().lower(), []).append(row)
        by_sub.setdefault((row.get("Subcategory") or "").strip().lower(), []).append(row)
    for row in rows:
        sec = SECTION_OF.get((row.get("Category") or "").strip().lower(), "coffee")
        name = (row.get("Item Name") or "").strip()
        brand = (row.get("Brand") or "").strip()
        base = row_slug(row)
        if not base:
            continue
        key = sec + "/" + base
        n = seen.get(key, 0)
        seen[key] = n + 1
        pid = base if not n else "%s-%d" % (base, n + 1)
        page = build(row, pid, by_brand, by_sub, rates_base, rates_map)
        path = os.path.join(root, sec, pid, "index.html")
        os.makedirs(os.path.dirname(path), exist_ok=True)
        if os.path.exists(path) and open(path, encoding="utf-8").read() == page:
            unchanged += 1
        else:
            open(path, "w", encoding="utf-8").write(page)
            written += 1
        urls.append("%s%s/%s/" % (SITE, sec, pid))
        catalog.append({
            "n": name, "b": brand, "c": (row.get("Category") or "").strip(),
            "s": (row.get("Subcategory") or "").strip(), "i": img_url(row.get("Image URL")),
            "l": (row.get("Seller Link") or "").strip(), "u": (row.get("Original Website URL") or "").strip(),
            "sn": (row.get("Seller Name") or "").strip(), "p": (row.get("Seller Price") or "").strip(),
            "pc": (row.get("Currency") or "").strip(), "st": (row.get("Stock Status") or "").strip(),
            "ch": (row.get("Date Checked") or "").strip(), "br": (row.get("Brew Compatibility") or "").strip(),
            "bl": img_url(row.get("Brand Logo")),
        })
        keep.add(sec + "/" + pid)
    pruned = 0
    for sec in SECTIONS:
        d = os.path.join(root, sec)
        if not os.path.isdir(d):
            continue
        for entry in sorted(os.listdir(d)):
            full = os.path.join(d, entry)
            if not os.path.isdir(full):
                continue
            if (sec + "/" + entry) in keep:
                continue
            page = os.path.join(full, "index.html")
            if not os.path.exists(page):
                continue
            try:
                if 'http-equiv="refresh"' in open(page, encoding="utf-8").read():
                    continue          # a redirect stub, not a product page
            except Exception:
                pass
            os.remove(page)
            try:
                os.rmdir(full)
            except OSError:
                pass
            pruned += 1
    # An address that moved keeps working: a redirect stub at the old path.
    by_pid = {}
    for u in urls:
        parts = u[len(SITE):].rstrip("/").split("/")
        if len(parts) == 2:
            by_pid[parts[1]] = parts[0]
    moved = 0
    try:
        req = urllib.request.Request(SITE + "sitemap-products.xml", headers={"User-Agent": "fenjan-gen"})
        with urllib.request.urlopen(req, timeout=30) as resp:
            old_urls = re.findall(r"<loc>([^<]+)</loc>", resp.read().decode("utf-8", "replace"))
    except Exception as exc:
        old_urls = []
        print("redirect stubs: could not read the previous sitemap (%s)" % exc)
    for u in old_urls:
        rest = u.replace(SITE, "").strip("/")
        if "/" not in rest:
            continue
        sec, pid = rest.split("/", 1)
        if sec not in SECTIONS or (sec + "/" + pid) in keep:
            continue
        new_sec = by_pid.get(pid)
        if not new_sec:
            continue                  # the product left the catalogue: leave it alone
        d = os.path.join(root, sec, pid)
        os.makedirs(d, exist_ok=True)
        with open(os.path.join(d, "index.html"), "w", encoding="utf-8") as f:
            f.write(stub_page(pid, new_sec))
        moved += 1
    if moved:
        print("redirect stubs: %d" % moved)

    # id -> section, so the old product.html?id= address can redirect to the static page
    pmap = {}
    for u in urls:
        parts = u[len(SITE):].rstrip("/").split("/")
        if len(parts) == 2:
            pmap[parts[1]] = parts[0]
    with open(os.path.join(root, "product-map.json"), "w", encoding="utf-8") as f:
        json.dump(pmap, f, separators=(",", ":"), sort_keys=True)
    print("product-map.json: %d entries" % len(pmap))

    # The catalogue the site itself reads: one static file, no Google in the path.
    cat_path = os.path.join(root, "products.json")
    payload = {"v": 1, "generated": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"), "rows": catalog}
    with open(cat_path, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))
    print("products.json: %d rows, %d KB" % (len(catalog), os.path.getsize(cat_path) // 1024))

    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    sm = ['<?xml version="1.0" encoding="UTF-8"?>',
          '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
    for u in urls:
        sm.append("  <url><loc>%s</loc><lastmod>%s</lastmod><changefreq>weekly</changefreq></url>" % (u, today))
    sm.append("</urlset>")
    open(os.path.join(root, "sitemap-products.xml"), "w", encoding="utf-8").write("\n".join(sm) + "\n")
    print("products: %d pages (%d written, %d unchanged, %d stale removed), %d sitemap urls" % (len(urls), written, unchanged, pruned, len(urls)))


if __name__ == "__main__":
    main()
