#!/usr/bin/env python3
"""Fetch the free-licence hero photographs for the guides and store them here.

Each photograph is Pexels, free for commercial use without attribution, but we
record the source page and the photographer in images/guides/CREDITS.md so the
provenance can be proved. Nothing from a seller or a brand is used here.
"""
import io
import os
import sys
import urllib.request

from PIL import Image

UA = ("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")

# base name, pexels photo id, slug for the file, photographer, source page
HEROES = [
    ("coffee-gifts-hero", "15684222", "Ece Ebrar TOYCU", "a-bag-with-coffee-beans-15684222"),
    ("espresso-cup-hero", "37852718", "Ibrahim KARASU", "warm-espresso-in-white-ceramic-cup-on-saucer-37852718"),
    ("espresso-machine-hero", "33317023", "Nour Alhoda", "modern-espresso-machine-in-a-cafe-setting-33317023"),
    ("grind-size-hero", "39963132", "Raymond Petrik", "close-up-of-coffee-grinder-dispensing-grounds-39963132"),
    ("matcha-hero", "8474099", "Cup of Couple", "matcha-powder-in-a-bowl-8474099"),
]


def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read()


def main():
    root = sys.argv[1] if len(sys.argv) > 1 else "."
    outdir = os.path.join(root, "images", "guides")
    os.makedirs(outdir, exist_ok=True)
    made = 0
    for base, pid, who, slug in HEROES:
        big = os.path.join(outdir, base + "-1600.jpg")
        small = os.path.join(outdir, base + "-800.jpg")
        if os.path.exists(big) and os.path.exists(small):
            print("have %s" % base)
            continue
        url = "https://images.pexels.com/photos/%s/pexels-photo-%s.jpeg?auto=compress&cs=tinysrgb&w=2000" % (pid, pid)
        data = fetch(url)
        im = Image.open(io.BytesIO(data))
        im.load()
        if im.width < 1000:
            raise SystemExit("%s came back %dx%d, too small for a hero" % (base, im.width, im.height))
        im = im.convert("RGB")
        wide = im.copy()
        wide.thumbnail((1600, 1600), Image.LANCZOS)
        wide.save(big, "JPEG", quality=82, optimize=True, progressive=True)
        narrow = im.copy()
        narrow.thumbnail((800, 800), Image.LANCZOS)
        narrow.save(small, "JPEG", quality=82, optimize=True, progressive=True)
        made += 1
        print("wrote %s (%dx%d) and %s" % (base + "-1600.jpg", wide.width, wide.height, base + "-800.jpg"))

    lines = ["# Guide hero credits", "",
             "Every photograph below is from Pexels, free for commercial use without attribution.",
             "We record the source and the photographer so the provenance can be proved.", ""]
    for base, pid, who, slug in HEROES:
        lines.append("- `%s-1600.jpg` / `%s-800.jpg` - %s, Pexels. Source: https://www.pexels.com/photo/%s/" % (base, base, who, slug))
    with open(os.path.join(outdir, "CREDITS.md"), "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")
    print("heroes written: %d" % made)


if __name__ == "__main__":
    main()
