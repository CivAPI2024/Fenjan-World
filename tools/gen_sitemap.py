#!/usr/bin/env python3
"""Regenerate the Fenjan World sitemap from the published Google Sheet.

The site is a set of static pages that read the sheet in the browser, so the
sitemap has to be rebuilt whenever rows are added or switched on.

    python3 tools/gen_sitemap.py                 # writes into the current directory
    python3 tools/gen_sitemap.py /path/to/repo   # writes into that directory

It writes four files, all of which belong at the repository root:

    sitemap.xml            an index that points at the three below
    sitemap-pages.xml      the fixed pages: home, categories, gifts, guides, quiz, sign-up, legal
    sitemap-brands.xml     one URL per brand
    sitemap-products.xml   one URL per published product

Only rows that the site itself would show are listed: a row with no Item Name,
or with Published set to no/n/false/0/draft/hide/hidden, is skipped, exactly as
app.js skips it. Product slugs are built the same way app.js builds them, so a
URL in the sitemap is a URL the site answers.

Run it after every catalogue change, then upload the four files to the
repository root. Standard library only; no dependencies to install.
"""
import csv
import io
import re
import sys
import unicodedata
import urllib.request
from datetime import datetime, timezone

CSV_URL = ("https://docs.google.com/spreadsheets/d/e/"
           "2PACX-1vQBgluOmVFwE7Qlfn6FsM8Ztusuifr41fRccscoH0CFmyDtU899A--DfH8SiNsStsA-fC2Mss-QEiwV/pub?output=csv")
SITE = "https://fenjan.world/"
SECTION_OF = {
    "coffee": "coffee", "tea": "tea", "matcha": "tea", "machines": "machines",
    "brewers": "machines", "brewing gear": "machines", "drinkware": "cups",
    "accessories": "cups", "syrups & flavors": "coffee",
}
HIDDEN = re.compile(r"^(no|n|false|0|draft|hide|hidden)$", re.I)
SECTIONS = ["coffee", "tea", "machines", "cups"]


def slug(s):
    """Same rules as slug() in assets/app.js."""
    s = (s or "").lower()
    s = unicodedata.normalize("NFD", s)
    s = "".join(c for c in s if not unicodedata.combining(c))
    s = re.sub(r"[^a-z0-9]+", "-", s).strip("-")
    return s[:80]


def fetch():
    with urllib.request.urlopen(CSV_URL, timeout=90) as r:
        return r.read().decode("utf-8", "replace")


def rows(text):
    data = list(csv.reader(io.StringIO(text)))
    if not data:
        return []
    head = [h.strip() for h in data[0]]
    ix = {h: i for i, h in enumerate(head)}
    out = []
    for row in data[1:]:
        get = lambda k: (row[ix[k]].strip() if k in ix and ix[k] < len(row) else "")
        name = get("Item Name")
        if not name or HIDDEN.match(get("Published")):
            continue
        out.append({
            "name": name,
            "brand": get("Brand"),
            "cat": get("Category"),
            "checked": get("Date Checked") if re.match(r"^\d{4}-\d{2}-\d{2}$", get("Date Checked")) else "",
        })
    return out


def urlset(entries):
    parts = ['<?xml version="1.0" encoding="UTF-8"?>',
             '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
    for loc, lastmod, freq, prio in entries:
        bits = ["  <url><loc>%s</loc>" % loc.replace("&", "&amp;")]
        if lastmod:
            bits.append("<lastmod>%s</lastmod>" % lastmod)
        bits.append("<changefreq>%s</changefreq><priority>%s</priority></url>" % (freq, prio))
        parts.append("".join(bits))
    parts.append("</urlset>\n")
    return "\n".join(parts)


def main(outdir="."):
    items = rows(fetch())
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    pages = [(SITE, today, "daily", "1.0"),
             (SITE + "category.html", today, "daily", "0.9")]
    pages += [(SITE + "category.html?c=" + s, today, "daily", "0.8") for s in SECTIONS]
    pages += [(SITE + "gifts.html", today, "weekly", "0.7"),
              (SITE + "brands.html", today, "weekly", "0.7"),
              (SITE + "guides.html", today, "monthly", "0.6"),
              (SITE + "quiz.html", today, "monthly", "0.5"),
              (SITE + "signup.html", today, "monthly", "0.5"),
              (SITE + "legal.html", today, "yearly", "0.2")]
    pages += [(SITE + "guides/" + g + "/", today, "monthly", "0.7") for g in
              ("grind-size", "espresso-machine", "matcha", "coffee-in-beirut",
               "coffee-gifts", "espresso-cup", "istanbul")]
    pages += [(SITE + "about/", today, "monthly", "0.5")]
    brands = sorted({i["brand"] for i in items if i["brand"]})
    brand_urls = [(SITE + "brand.html?b=" + urllib.request.quote(b), today, "weekly", "0.5") for b in brands]
    product_urls = []
    for i in items:
        pid = slug(i["brand"] + "-" + i["name"])
        if not pid:
            continue
        product_urls.append((SITE + SECTION_OF.get((i["cat"] or "").lower(), "coffee") + "/" + pid + "/", i["checked"] or today, "weekly", "0.6"))

    files = {
        "sitemap-pages.xml": urlset(pages),
        "sitemap-brands.xml": urlset(brand_urls),
        "sitemap-products.xml": urlset(product_urls),
    }
    for name, body in files.items():
        with open(outdir.rstrip("/") + "/" + name, "w", encoding="utf-8") as f:
            f.write(body)

    now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    index = ['<?xml version="1.0" encoding="UTF-8"?>',
             '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
    for name in ("sitemap-pages.xml", "sitemap-brands.xml", "sitemap-products.xml"):
        index.append("  <sitemap><loc>%s%s</loc><lastmod>%s</lastmod></sitemap>" % (SITE, name, now))
    index.append("</sitemapindex>\n")
    with open(outdir.rstrip("/") + "/sitemap.xml", "w", encoding="utf-8") as f:
        f.write("\n".join(index))

    print("products %d, brands %d, pages %d, total %d URLs"
          % (len(product_urls), len(brand_urls), len(pages), len(product_urls) + len(brand_urls) + len(pages)))


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else ".")
