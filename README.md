# Patch 7 — import from ANY store (not just Takealot)

## Why this was needed
Your file was **"Your Shopping Cart – Sony Music South Africa.html"**, but everything
in patch 6 keyed on **PLID** — a Takealot-only id. Sony Music has none, so that file
would have imported **zero gifts**, even after fixing the 404.

## What changed
The importer no longer calls any store's private API. A saved cart page **already
contains** the title, price and image for every line item, so we read them straight
out of the HTML.

Extraction tries, in order of reliability:
1. **JSON-LD** (`schema.org/Product`, `ItemList`) — most sites
2. **Microdata** (`itemtype=".../Product"`)
3. **Inline app state** (Shopify `cart.items`, `__NEXT_DATA__`) — **Sony Music is Shopify**
4. **Open Graph** — only as a last resort

Identity is now the **canonical product URL** (tracking params stripped), not a store id.
So dedupe works across Sony, Takealot, Amazon, any Shopify store — and across stores.

## ⚠️ Fix the 404 first
The routes still aren't in `server/index.js`. Copy in `importers.js`, then paste both
routes from `SERVER_ROUTES.md`. **Note the import line changed** — delete the old
`plidsFromHtml…` import.

Verify: `curl -X POST http://localhost:4000/api/gifts/import-file` → "Missing token", not 404.

## Traps handled (20 unit tests, all passing)
- **Shopify stores money in CENTS.** `77900` is R779, not R77,900. Silently 100× wrong otherwise.
- **EU vs US decimals.** `1.234,56` and `1,234.56` are the same number.
- **"Your Shopping Cart" is not a gift.** Open Graph describes the *page*, so it's
  suppressed whenever real products are found.
- **Cheapest wins, and 0 never wins.** An unknown price (0) must never overwrite a real one.
- **utm/fbclid params stripped** before comparing URLs, or the same product looks like two.

## If your Sony file still imports nothing
Run the inspector — it shows exactly what we can see in your file:

```bash
cd server
node inspect-html.js "C:\path\to\Your Shopping Cart - Sony Music South Africa.html"
```

If it finds nothing it reports which signals the file *does* contain (JSON-LD? Shopify?
microdata?). Paste that output and I'll add a handler for it.

**Tip:** save with **"Webpage, Complete"** rather than "HTML Only" — some carts render
their contents from JS, and Complete captures more.

## Files
| File | Action |
|---|---|
| `server/importers.js` | **replace** (was PLID-based, now store-agnostic) |
| `server/inspect-html.js` | **NEW** diagnostic |
| `SERVER_ROUTES.md` | routes (import line changed!) |
| `client/src/components/ImportPanel.jsx` | replace |
| `client/src/components/ImportReview.jsx` | replace |

Keep `server/wishlist.js` and `server/scrape.js` — the Wishlist and URL tabs use them.
