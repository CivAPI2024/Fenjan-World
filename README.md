# Fenjan World

A catalogue of coffee, tea, matcha, machines and cups. Visitors browse, compare
and then buy from the seller. The site does not sell, take payment, hold stock
or ship anything.

Live at **https://fenjan.world**, served by GitHub Pages from the **main**
branch of this repository. Pushing to `main` publishes; there is no build step
and no server.

Operated by Ceratonia Siliqua Group EOOD, UIC 204337419, Sofia, Bulgaria.

## The one thing to understand first

**The catalogue is not in this repository.** It lives in a Google Sheet, and the
site fetches the published CSV of that sheet in the browser every time a page
loads. Editing the sheet changes the site within a minute or two, with no
deploy.

The published CSV the site reads:

```
https://docs.google.com/spreadsheets/d/e/2PACX-1vQBgluOmVFwE7Qlfn6FsM8Ztusuifr41fRccscoH0CFmyDtU899A--DfH8SiNsStsA-fC2Mss-QEiwV/pub?output=csv
```

That URL is in `assets/app.js` as `CSV_URL`, and in `tools/gen_sitemap.py`. If
the sheet is ever replaced, both must change together.

## What counts as live

The site and the generators apply the same rules, so a page can never list
something the catalogue hides:

- A row with no **Item Name** is skipped.
- A row whose **Published** column is `no`, `n`, `false`, `0`, `draft`, `hide`
  or `hidden` is skipped. Anything else, including an empty cell, is published.
- A row with no **Seller Price** (or a price of zero) still appears, but shows
  "Price at the seller" instead of a figure, and is not sorted or banded by price.
- A row with no **Image URL** shows the brand name on a cream card instead of a
  photograph.

Those rules live in `toItem()` in `assets/app.js` and in `rows()` in
`tools/gen_sitemap.py`. Change one, change both.

## Pages

All at the root, all static HTML, all relative links.

| Page | What it does |
| --- | --- |
| `index.html` | Home: hero, four category tiles, "Added this week", shop by brand, quiz prompt, guides, newsletter strip |
| `category.html` | The catalogue with filters and sorting. Reads `?c=` (coffee, tea, machines, cups, gifts), `?q=`, `?type=`, `?brand=`, `?price=`, `?sort=` so a filtered view can be shared |
| `product.html` | One product: photos, price, where to buy, seller table, details, similar products. Reads `?id=` |
| `brands.html` | Every brand A to Z, with logos where there is one |
| `brand.html` | One brand's products. Reads `?b=` |
| `gifts.html` | Three shelves by price: under €25, €25–€75, over €75 |
| `guides.html` | Brewing, buying and recipes, with related products |
| `quiz.html` | Three questions, then suggested products |
| `saved.html` | The visitor's saved items, stored in their own browser |
| `signup.html` | The newsletter form, posting to Formspree |
| `legal.html` | Legal notice, privacy, cookies, terms, disclosure, takedown, accessibility |
| `404.html` | Not found. Kept out of search engines |
| `preview/index.html` | A redirect to the root, left for links already shared |

## Assets

- `assets/app.js` — all behaviour: reading and parsing the CSV, the category
  filters and sorting, price bands and currency conversion, saved items, the
  search suggestions, the quiz, the seller table, structured data for search
  engines, and the menu's active state.
- `assets/app.css` — the whole design, one stylesheet.
- `assets/logos.js` — brand marks used when the sheet has no logo for a brand.
- `rates.json` — exchange rates, EUR-based, from the European Central Bank,
  with AED and LBP added as pegs. See below.
- `robots.txt`, `sitemap.xml` — search engine files.

## Prices and currencies

Sellers price in their own currency. The site converts every price to euros so
products can be compared, sorts and bands by that euro value, and shows the
seller's own price underneath on the card and the product page. Structured data
always carries the seller's real price and currency, never the converted one.

`rates.json` holds `{"base": "EUR", "rates": {"USD": 1.0585, ...}}`, where a
rate is how many units of that currency one euro buys. The European Central
Bank publishes the rates; `tools/gen_rates.py` downloads them and adds two
currencies the ECB does not list:

- **AED** at 3.6725 per US dollar — the UAE dirham peg.
- **LBP** at 89,500 per US dollar — the Banque du Liban official rate.

A currency with no rate is left out of the file rather than guessed at, and the
site shows the seller's price with a note instead of comparing it.

## Generators

Both read the same published CSV and apply the same rules as the site.

- `python3 tools/gen_sitemap.py` writes `sitemap.xml` (an index),
  `sitemap-pages.xml`, `sitemap-brands.xml` and `sitemap-products.xml`. Run
  `.github/workflows/sitemap.yml` does this daily at 04:17 UTC and commits the
  result if anything changed.
- `python3 tools/gen_rates.py` writes `rates.json`.
  `.github/workflows/rates.yml` runs it daily at 16:37 UTC, after the ECB
  publishes.

Both can be run by hand from the Actions tab, and both commit with the
repository's own token — no personal token is involved.

## Deploying

Push to `main`. GitHub Pages publishes within a minute or two, and the CDN then
caches the HTML and assets for about ten minutes, so a change can take a little
while to appear for everyone.

**A bad push takes the live site down.** Two rules learned the hard way:

1. **Never rename or delete a live file to replace it.** Upload the replacement
   over the same name. If GitHub's upload page offers you a copy called
   `name (2).html` instead of replacing, stop and check what happened — do not
   delete the live file first, and do not move it aside "just for a moment".
2. **Check the served URL, not the repository.** A file can be right in the repo
   and still be served from a stale cache. Fetch the live address before
   believing a change has landed.

## Common jobs

**Add a product.** Add a row to the sheet with Item Name, Brand, Category,
Subcategory, Image URL, Seller Name, Seller Price, Currency, Seller Link, Date
Checked and Published = yes. It appears on the next page load. The sitemap picks
it up on the next daily run.

**Change a price.** Edit Seller Price or Currency in the sheet. Nothing else
needs to change; the euro figure is recalculated in the browser.

**Hide a product.** Set Published to `no`. It disappears from the catalogue,
from the filters and from the sitemap. Nothing is deleted.

**Add a brand.** Add a row with that brand name. A brand page appears by itself;
brands with no published rows have no page. A logo can be added later with a
`Brand Logo` column holding a URL, and the site will use it in place of the
built-in mark.

**Add a photo.** Put the image URL in Image URL. Images are loaded from the
seller's own server, lazily, and a broken one falls back to the brand name.

## Known gaps, honestly

- 108 published rows have no readable price, and 41 have no photo. They are
  shown behind the complete ones, not hidden.
- Stock status is blank on most rows, so "in stock" and "out of stock" can
  rarely be shown.
- Every product still lives behind `product.html?id=...`, so search engines see
  one template rather than one page per product. Static per-product pages are
  being built.
- Sign-up posts to Formspree. There is no confirmation email and no unsubscribe
  yet; those need an email service.
- There is no admin dashboard. The sheet is the dashboard.

## Legal text

The legal text lives only at `/legal.html`. Its sections are addressed as `/legal.html#<id>` (`#about`, `#contact`, `#disclaimer`, `#privacy`, `#cookies`, `#terms`, `#disclosure`, `#takedown`, `#accessibility`). No page carries its own legal block, and no link may point at `/#<id>`: that anchor no longer exists on the home page.

## Photography

There is no editorial photography yet. Guides and cards use real catalogue images cropped consistently; where a piece has no suitable product image it gets the type-led treatment with the cup mark. Real photography is the upgrade here, so treat it as a known gap rather than a permanent accident.
