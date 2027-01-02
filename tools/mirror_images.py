#!/usr/bin/env python3
"""Copy product photos onto our own host.

Shopify's CDN is reliable and allows hotlinking, so those rows are left alone.
Every other image host is a brand site: several of them block or throttle
hotlinks from some networks, and for that reader the photo is a broken icon.
Each such photo is downloaded once from the runner, checked to be a real image,
resized to 600px on the long edge and saved as images/products/t-<slug>.jpg.
image-map.json remembers which original URL became which file, and
tools/gen_products.py rewrites the page and products.json from that map.
"""
import io
import json
import os
import re
import sys
import unicodedata
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urlparse, quote

try:
    from PIL import Image
except ImportError:          # the workflow installs Pillow; fail loudly if not
    Image = None

UA = ("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")
SKIP_HOSTS = ("cdn.shopify.com",)
OURS = "fenjan.world"


def slug(s):
    s = (s or "").lower()
    s = unicodedata.normalize("NFD", s)
    s = "".join(c for c in s if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")


def key(url):
    url = (url or "").strip()
    if url.startswith("http://"):
        url = "https://" + url[len("http://"):]
    return url


def fetch(url):
    parts = urlparse(url)
    path = quote(parts.path, safe="/%:@&=+$,~()!*'")
    query = quote(parts.query, safe="=&%:+,~()!*'")
    url = "%s://%s%s%s" % (parts.scheme, parts.netloc, path, ("?" + query) if query else "")
    req = urllib.request.Request(url, headers={
        "User-Agent": UA,
        "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
    })
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read(), r.headers.get("Content-Type", "") or ""


def main():
    root = sys.argv[1] if len(sys.argv) > 1 else "."
    if Image is None:
        print("Pillow is not installed; nothing mirrored")
        return 1
    with open(os.path.join(root, "products.json"), encoding="utf-8") as f:
        rows = json.load(f).get("rows", [])
    map_path = os.path.join(root, "image-map.json")
    mapping = {}
    if os.path.exists(map_path):
        try:
            with open(map_path, encoding="utf-8") as f:
                mapping = json.load(f)
        except Exception:
            mapping = {}
    outdir = os.path.join(root, "images", "products")
    os.makedirs(outdir, exist_ok=True)
    logodir = os.path.join(root, "images", "brands")
    os.makedirs(logodir, exist_ok=True)

    made = skipped = failed = 0
    fails = {}
    seen = {}
    todo = []
    for row in rows:
        raw = (row.get("i") or "").strip()
        if not raw or OURS in raw:
            continue
        host = urlparse(key(raw)).netloc.lower()
        if any(host == h or host.endswith("." + h) for h in SKIP_HOSTS):
            continue
        k = key(raw)
        local = mapping.get(k)
        if local and os.path.exists(os.path.join(root, local.lstrip("/"))):
            skipped += 1
            continue
        base = "t-" + (slug((row.get("b") or "") + " " + (row.get("n") or "")) or slug(host) or "image")
        n = seen.get(base, 0)
        seen[base] = n + 1
        fname = base + ("" if not n else "-%d" % (n + 1)) + ".jpg"
        todo.append((k, fname, host))
    print("to mirror: %d (already had %d)" % (len(todo), skipped))

    def work(item):
        k, fname, host = item
        try:
            data, ctype = fetch(k)
            if "image" not in ctype.lower():
                raise ValueError("content-type %s" % (ctype or "none"))
            if len(data) < 2000:
                raise ValueError("only %d bytes" % len(data))
            im = Image.open(io.BytesIO(data))
            im.load()
            if im.width < 40 or im.height < 40:
                raise ValueError("too small %dx%d" % (im.width, im.height))
            if im.mode in ("RGBA", "LA", "P"):
                im = im.convert("RGBA")
                bg = Image.new("RGB", im.size, (255, 255, 255))
                bg.paste(im, mask=im.split()[-1])
                im = bg
            else:
                im = im.convert("RGB")
            im.thumbnail((600, 600), Image.LANCZOS)
            im.save(os.path.join(outdir, fname), "JPEG", quality=82, optimize=True, progressive=True)
            return (k, fname, host, None)
        except Exception as exc:
            return (k, fname, host, str(exc))

    with ThreadPoolExecutor(max_workers=10) as pool:
        for k, fname, host, err in pool.map(work, todo):
            if err:
                failed += 1
                fails[host] = fails.get(host, 0) + 1
                print("failed %s (%s)" % (k, err))
            else:
                mapping[k] = "/images/products/" + fname
                made += 1
    # Brand marks are hotlinked from the same brand hosts, and a broken mark in a
    # header is worse than a broken photo. Same treatment, smaller target.
    logo_urls = {}
    for row in rows:
        raw = (row.get("bl") or "").strip()
        if not raw or OURS in raw:
            continue
        k = key(raw)
        if k in mapping:
            continue
        logo_urls.setdefault(k, row.get("b") or "brand")

    def work_logo(item):
        k, brand = item
        try:
            data, ctype = fetch(k)
            ct = ctype.lower()
            if "image" not in ct:
                raise ValueError("content-type %s" % (ctype or "none"))
            if len(data) < 200:
                raise ValueError("only %d bytes" % len(data))
            name = slug(brand) or "brand"
            if "svg" in ct:
                if b"<svg" not in data[:4000].lower():
                    raise ValueError("not an svg")
                fname = name + ".svg"
                with open(os.path.join(logodir, fname), "wb") as fh:
                    fh.write(data)
            else:
                im = Image.open(io.BytesIO(data))
                im.load()
                if im.width < 16 or im.height < 16:
                    raise ValueError("too small %dx%d" % (im.width, im.height))
                if im.mode in ("RGBA", "LA", "P"):
                    im = im.convert("RGBA")
                else:
                    im = im.convert("RGB")
                if max(im.size) > 512:
                    im.thumbnail((256, 256), Image.LANCZOS)
                fname = name + ".png"
                im.save(os.path.join(logodir, fname), "PNG", optimize=True)
            return (k, fname, urlparse(k).netloc, None)
        except Exception as exc:
            return (k, None, urlparse(k).netloc, str(exc))

    logo_made = logo_failed = 0
    if logo_urls:
        with ThreadPoolExecutor(max_workers=10) as pool:
            for k, fname, host, err in pool.map(work_logo, list(logo_urls.items())):
                if err:
                    logo_failed += 1
                    fails[host] = fails.get(host, 0) + 1
                    print("logo failed %s (%s)" % (k, err))
                else:
                    mapping[k] = "/images/brands/" + fname
                    logo_made += 1
        print("logos: mirrored %d, failed %d" % (logo_made, logo_failed))

    with open(map_path, "w", encoding="utf-8") as f:
        json.dump(mapping, f, ensure_ascii=False, indent=0, sort_keys=True)
    print("photos: mirrored %d new, %d already had one, %d failed, map now %d" % (made, skipped, failed, len(mapping)))
    for host, count in sorted(fails.items(), key=lambda x: -x[1]):
        print("  failed %-34s %d" % (host, count))
    return 0


if __name__ == "__main__":
    sys.exit(main())
