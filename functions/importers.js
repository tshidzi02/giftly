// Store-agnostic gift import.
//
// A saved cart/wishlist page ALREADY contains the title, price and image for
// every line item — so we read them straight out of the HTML instead of calling
// any store's private API. That's what makes this work for Sony Music, Takealot,
// Amazon, Shopify stores, and anything else that emits standard markup.
//
// Extraction, in order of reliability:
//   1. JSON-LD  (schema.org Product / ItemList / Offer)  — most reliable
//   2. Microdata (itemtype="…/Product", itemprop="name|price|image")
//   3. Inline app state (Shopify `cart.items`, __NEXT_DATA__, etc.)
//   4. Open Graph  (single-product pages)
//
// Each extractor also captures a `currency` field wherever the source
// exposes one (JSON-LD priceCurrency, microdata itemprop="priceCurrency",
// Shopify's inline `currency`/`currency_code`, or OG price:currency meta).
// Conversion to ZAR happens separately, in currency.js — this file only
// extracts what's on the page.
//
// CROSS-SITE / CROSS-PRESSING DUPLICATES: the same physical product can show
// up from two different stores with two different URLs, and often with two
// differently-worded titles (a bare "Damn" vs a storefront's fully-decorated
// "DAMN. 2LP Vinyl Album Gatefold Cover"). See the matching section below —
// it strips packaging/format noise words, then requires BOTH an overlap
// check and a Jaccard check to pass before calling two titles the same
// product, which avoids matching two different albums by the same artist.

/* ------------------------------- helpers --------------------------------- */

function decodeEntities(s = '') {
  return String(s)
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(d))
    .replace(/\s+/g, ' ')
    .trim();
}

export function toPrice(raw) {
  if (raw == null || raw === '') return 0;
  if (typeof raw === 'number') return raw > 0 ? raw : 0;

  let s = String(raw).trim();

  // Strip currency words/symbols, keep digits and separators.
  s = s.replace(/[^\d.,]/g, '');
  if (!s) return 0;

  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');

  if (lastComma > -1 && lastDot > -1) {
    // Both present: whichever is LAST is the decimal separator.
    // "1.234,56" (EU) vs "1,234.56" (US/ZA)
    if (lastComma > lastDot) s = s.replace(/\./g, '').replace(',', '.');
    else s = s.replace(/,/g, '');
  } else if (lastComma > -1) {
    // Only commas. "1,234" = thousands; "12,99" = decimal.
    const after = s.length - lastComma - 1;
    if (after === 3 && /^\d{1,3}(,\d{3})+$/.test(s)) s = s.replace(/,/g, '');
    else s = s.replace(',', '.');
  } else {
    // Only dots. "1.234" could be thousands; "12.99" is decimal.
    if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  }

  const n = parseFloat(s);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function absolutize(url, base) {
  if (!url) return '';
  try {
    return new URL(String(url).trim(), base || undefined).href;
  } catch {
    return '';
  }
}

/** Strip tracking params so the same product doesn't look like two products. */
export function canonicalUrl(url) {
  try {
    const u = new URL(url);
    const junk = /^(utm_|fbclid|gclid|ref|ref_|_ga|mc_|pk_|variant$|srsltid)/i;
    [...u.searchParams.keys()].forEach((k) => {
      if (junk.test(k)) u.searchParams.delete(k);
    });
    u.hash = '';
    let s = u.href;
    if (s.endsWith('/')) s = s.slice(0, -1);
    return s;
  } catch {
    return String(url || '').trim();
  }
}

function pickImage(img) {
  if (!img) return '';
  if (typeof img === 'string') return img;
  if (Array.isArray(img)) return pickImage(img[0]);
  return img.url || img.contentUrl || img.src || '';
}

/* ------------------------------ 1. JSON-LD -------------------------------- */

function fromJsonLd(html, baseUrl) {
  const out = [];
  const blocks = html.match(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi) || [];

  const visit = (n) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) return n.forEach(visit);

    const type = String(n['@type'] || '');

    if (/product/i.test(type)) {
      const offers = Array.isArray(n.offers) ? n.offers[0] : n.offers;
      out.push({
        title: decodeEntities(n.name || ''),
        price: toPrice(offers?.price ?? offers?.lowPrice ?? n.price),
        currency: offers?.priceCurrency || '',
        image: absolutize(pickImage(n.image), baseUrl),
        link: absolutize(n.url || offers?.url || '', baseUrl),
      });
    }

    // ItemList wraps a cart's line items.
    if (n.itemListElement) visit(n.itemListElement);
    if (n.item) visit(n.item);
    if (n['@graph']) visit(n['@graph']);
  };

  for (const b of blocks) {
    const body = b.replace(/<script[^>]*>/i, '').replace(/<\/script>/i, '').trim();
    try {
      visit(JSON.parse(body));
    } catch {
      /* malformed JSON-LD is common; skip it */
    }
  }
  return out;
}

/* ----------------------------- 2. Microdata ------------------------------- */

function fromMicrodata(html, baseUrl) {
  const out = [];
  // Split on Product scopes. Crude but effective, and dependency-free.
  const chunks = html.split(/itemtype\s*=\s*["'][^"']*schema\.org\/Product["']/i);
  if (chunks.length < 2) return out;

  for (let i = 1; i < chunks.length; i++) {
    const scope = chunks[i].slice(0, 4000); // a line item won't be longer

    const prop = (name) => {
      // itemprop="name">TEXT<   or   itemprop="price" content="123"
      const c = scope.match(
        new RegExp(`itemprop\\s*=\\s*["']${name}["'][^>]*content\\s*=\\s*["']([^"']+)["']`, 'i')
      );
      if (c) return decodeEntities(c[1]);
      const t = scope.match(
        new RegExp(`itemprop\\s*=\\s*["']${name}["'][^>]*>([^<]{1,300})<`, 'i')
      );
      return t ? decodeEntities(t[1]) : '';
    };

    const imgM = scope.match(/itemprop\s*=\s*["']image["'][^>]*src\s*=\s*["']([^"']+)["']/i);
    const urlM = scope.match(/itemprop\s*=\s*["']url["'][^>]*href\s*=\s*["']([^"']+)["']/i);

    const title = prop('name');
    if (!title) continue;

    out.push({
      title,
      price: toPrice(prop('price')),
      currency: prop('priceCurrency'),
      image: absolutize(imgM ? imgM[1] : prop('image'), baseUrl),
      link: absolutize(urlM ? urlM[1] : prop('url'), baseUrl),
    });
  }
  return out;
}

/* --------------------------- 3. Inline app state -------------------------- */

function fromInlineState(html, baseUrl) {
  const out = [];
  const blocks = html.match(/<script[^>]*>([\s\S]*?)<\/script>/gi) || [];

  const visit = (n, depth = 0) => {
    if (!n || depth > 12 || typeof n !== 'object') return;
    if (Array.isArray(n)) return n.forEach((x) => visit(x, depth + 1));

    // A cart line item looks like: title/name + price + (url|handle|link)
    const title = n.product_title || n.title || n.name || n.productName;
    const rawPrice =
      n.final_line_price ?? n.line_price ?? n.final_price ?? n.price ?? n.unit_price;
    const url = n.url || n.link || n.product_url || (n.handle ? `/products/${n.handle}` : '');

    if (typeof title === 'string' && title.trim() && rawPrice != null) {
      let price = toPrice(rawPrice);
      // Shopify (and others) store money in CENTS as an integer.
      if (typeof rawPrice === 'number' && Number.isInteger(rawPrice) && rawPrice >= 1000) {
        price = rawPrice / 100;
      }
      out.push({
        title: decodeEntities(title),
        price,
        // Shopify carts typically carry currency at the cart/shop level
        // (currency / currency_code / presentment_currency), not per line item.
        currency: n.currency || n.currency_code || n.presentment_currency || '',
        image: absolutize(pickImage(n.image || n.featured_image || n.img), baseUrl),
        link: absolutize(url, baseUrl),
      });
    }

    for (const v of Object.values(n)) visit(v, depth + 1);
  };

  for (const b of blocks) {
    const body = b.replace(/<script[^>]*>/i, '').replace(/<\/script>/i, '').trim();
    if (!body || !/price/i.test(body)) continue;

    // Pure JSON block (__NEXT_DATA__ and friends)
    try {
      visit(JSON.parse(body));
      continue;
    } catch {
      /* not pure JSON */
    }

    // JS assignment: var cart = {...};  window.__STATE__ = {...}
    const m = body.match(/=\s*(\{[\s\S]{50,200000}\})\s*;?\s*$/);
    if (m) {
      try {
        visit(JSON.parse(m[1]));
      } catch {
        /* give up on this block */
      }
    }
  }
  return out;
}

/* ------------------------------ 4. Open Graph ----------------------------- */

function fromOpenGraph(html, baseUrl) {
  const meta = (keys) => {
    const tags = html.match(/<meta\s+[^>]*>/gi) || [];
    for (const key of keys) {
      for (const tag of tags) {
        if (!new RegExp(`(?:property|name)\\s*=\\s*["']${key}["']`, 'i').test(tag)) continue;
        const c = tag.match(/content\s*=\s*["']([^"']*)["']/i);
        if (c && c[1].trim()) return decodeEntities(c[1]);
      }
    }
    return '';
  };

  const title = meta(['og:title', 'twitter:title']);
  if (!title) return [];

  return [
    {
      title,
      price: toPrice(meta(['product:price:amount', 'og:price:amount'])),
      currency: meta(['product:price:currency', 'og:price:currency']) || '',
      image: absolutize(meta(['og:image:secure_url', 'og:image', 'twitter:image']), baseUrl),
      link: absolutize(meta(['og:url']) || baseUrl, baseUrl),
    },
  ];
}

/* ------------------------------ orchestration ----------------------------- */

/** Best-effort base URL, so relative links/images resolve. */
function findBaseUrl(html) {
  const canon = html.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i);
  if (canon) {
    try {
      return new URL(canon[1]).origin;
    } catch {
      /* ignore */
    }
  }
  const og = html.match(/<meta[^>]+property=["']og:url["'][^>]+content=["']([^"']+)["']/i);
  if (og) {
    try {
      return new URL(og[1]).origin;
    } catch {
      /* ignore */
    }
  }
  const base = html.match(/<base[^>]+href=["']([^"']+)["']/i);
  if (base) {
    try {
      return new URL(base[1]).origin;
    } catch {
      /* ignore */
    }
  }
  return '';
}

/**
 * Pull every product out of a saved cart/wishlist page, from ANY store.
 * @returns {Array<{title, price, currency, image, link}>}
 */
export function productsFromHtml(html = '') {
  if (!html.trim()) return [];
  const base = findBaseUrl(html);

  // Run every strategy and pool the results; dedupe sorts out the overlap.
  const all = [
    ...fromJsonLd(html, base),
    ...fromMicrodata(html, base),
    ...fromInlineState(html, base),
  ];

  // Only fall back to Open Graph if nothing structured was found — OG describes
  // the PAGE, so on a cart page it would yield "Your Shopping Cart" as a product.
  if (!all.length) all.push(...fromOpenGraph(html, base));

  return all.filter((p) => p.title && p.title.length > 1);
}

/** Products from a JSON file (a cart export, an API response, anything). */
export function productsFromJson(raw) {
  let data;
  try {
    data = typeof raw === 'string' ? JSON.parse(raw) : raw;
  } catch {
    throw new Error('That file is not valid JSON.');
  }

  const out = [];
  const visit = (n, depth = 0) => {
    if (!n || depth > 12 || typeof n !== 'object') return;
    if (Array.isArray(n)) return n.forEach((x) => visit(x, depth + 1));

    const title = n.title || n.name || n.product_title || n.productName;
    const rawPrice = n.price ?? n.final_price ?? n.line_price ?? n.amount;
    const url = n.url || n.link || n.product_url || n.href;

    if (typeof title === 'string' && title.trim() && (rawPrice != null || url)) {
      let price = toPrice(rawPrice);
      if (typeof rawPrice === 'number' && Number.isInteger(rawPrice) && rawPrice >= 1000) {
        price = rawPrice / 100;
      }
      out.push({
        title: decodeEntities(title),
        price,
        currency: n.currency || n.currency_code || n.price_currency || '',
        image: pickImage(n.image || n.featured_image || n.img) || '',
        link: String(url || ''),
      });
    }

    for (const v of Object.values(n)) visit(v, depth + 1);
  };

  visit(data);
  return out.filter((p) => p.title);
}

/* ------------------- title normalisation for matching ---------------------
 *
 * The same physical product can show up worded very differently across
 * stores: a bare "Damn" vs a storefront's decorated "DAMN. 2LP Vinyl Album
 * Gatefold Cover". A plain word-overlap score penalizes that mismatch badly,
 * because the decorated title has several extra words the bare one doesn't.
 * Fix: strip packaging/format noise before comparing at all, then require
 * BOTH an overlap-coefficient check (does the shorter title's content sit
 * entirely inside the longer one?) AND a Jaccard check (are they similar as
 * a whole?) — the second gate exists specifically so two different products
 * by the same artist/brand don't match on the brand name alone.
 * ------------------------------------------------------------------------- */

const STOPWORDS = new Set([
  'the', 'a', 'an', 'with', 'for', 'and', 'of', 'in', 'on', 'to', 'by', 'is',
  'are', 'new', 'official', 'pack', 'set', 'ft', 'feat', 'featuring',
  'vol', 'volume', 'includes',
]);

// Packaging/format descriptors that vary by store/pressing but don't change
// WHAT the product is — these must not count as evidence of a mismatch.
const FORMAT_NOISE = /^(\d*x?lp\d*|cd|vinyl|album|gatefold|cover|sleeve|edition|reissue|anniversary|deluxe|explicit|tracklist|record|records|disc|discs|boxset|box|remaster(ed)?|limited|import(ed)?)$/;

// Ordinal descriptors like "10th" (as in "10th Anniversary Edition") — noise, not identity.
const ORDINAL = /^\d+(st|nd|rd|th)$/;

function normalizeTitleTokens(title = '') {
  return String(title)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 1 && !STOPWORDS.has(w) && !FORMAT_NOISE.test(w) && !ORDINAL.test(w));
}

/**
 * @returns {{ jaccard: number, overlap: number }}
 *   jaccard = intersection / union             (how similar as a whole)
 *   overlap = intersection / min(|a|, |b|)      (does the shorter sit inside the longer?)
 */
function titleMatchScore(a, b) {
  const ta = new Set(normalizeTitleTokens(a));
  const tb = new Set(normalizeTitleTokens(b));
  if (!ta.size || !tb.size) return { jaccard: 0, overlap: 0 };
  let intersection = 0;
  for (const t of ta) if (tb.has(t)) intersection++;
  const union = new Set([...ta, ...tb]).size;
  return {
    jaccard: intersection / union,
    overlap: intersection / Math.min(ta.size, tb.size),
  };
}

// Both gates must pass. Overlap alone would let two different albums by the
// same artist match on "kendrick lamar" alone; Jaccard alone would reject a
// bare title against a heavily-decorated one. Together they catch the real
// cross-store duplicate while rejecting the false one.
const TITLE_OVERLAP_THRESHOLD = 0.6;
const TITLE_JACCARD_THRESHOLD = 0.4;

function isTitleMatch(a, b) {
  const { jaccard, overlap } = titleMatchScore(a, b);
  return overlap >= TITLE_OVERLAP_THRESHOLD && jaccard >= TITLE_JACCARD_THRESHOLD;
}

function extractPlid(link) {
  const m = String(link || '').match(/PLID(\d+)/i);
  return m ? m[1] : null;
}

/**
 * Find whichever cluster (see resolveAgainstExisting) best represents the
 * SAME product as `p`, checked in order of reliability:
 *   1. identical canonical URL
 *   2. same Takealot product ID (the URL format can differ, the ID can't)
 *   3. similar-enough title, after stripping packaging/format noise
 */
function findBestClusterMatch(p, clusters) {
  const pUrl = canonicalUrl(p.link);
  if (pUrl) {
    const exact = clusters.find((c) => canonicalUrl(c.current.link) === pUrl);
    if (exact) return { cluster: exact, reason: 'the exact same link' };
  }

  const pPlid = extractPlid(p.link);
  if (pPlid) {
    const samePlid = clusters.find((c) => extractPlid(c.current.link) === pPlid);
    if (samePlid) return { cluster: samePlid, reason: 'the same Takealot product' };
  }

  let best = null;
  let bestOverlap = 0;
  for (const c of clusters) {
    const { jaccard, overlap } = titleMatchScore(p.title, c.current.title);
    if (overlap >= TITLE_OVERLAP_THRESHOLD && jaccard >= TITLE_JACCARD_THRESHOLD && overlap > bestOverlap) {
      bestOverlap = overlap;
      best = c;
    }
  }
  if (best) return { cluster: best, reason: 'a very similar title' };
  return null;
}

/**
 * Resolve freshly-found products against everything already saved — AND
 * against each other, so multiple different-storefront duplicates of the
 * same product found within one single import also collapse correctly, not
 * just duplicates against the saved registry.
 *
 * Each "cluster" tracks the cheapest known version of one product's identity
 * seen so far. Every incoming product either:
 *   - starts a brand new cluster (nothing matched it), or
 *   - joins an existing cluster: if it's cheaper than that cluster's current
 *     best, it WINS (the pricier version — whether that's a saved DB row or
 *     something we already queued to add this run — is dropped/deleted),
 *     otherwise it's skipped and the cluster's current best stays put.
 *
 * Nothing happens quietly — every decision is recorded in `notes`.
 *
 * NOTE: prices are compared as-is, so callers should run
 * convertProductsToZAR() (see currency.js) on `products` BEFORE calling this,
 * or a $25 item could incorrectly look "cheaper" than an R450 item.
 *
 * @param {Array} products       products just scraped/fetched from this import
 * @param {Array} existingGifts  [{ id, link, title, price, image }] already saved
 * @returns {{ items, removed, notes }}
 *   items   - products to actually add
 *   removed - existing gift rows to delete from the DB
 *   notes   - [{ action: 'replaced'|'kept-existing', title, oldPrice, newPrice, matchedBy }]
 */
export function resolveAgainstExisting(products, existingGifts = []) {
  // One cluster per already-saved gift, seeded with its own current state.
  const clusters = existingGifts.map((g) => ({
    existingRow: g,           // the ORIGINAL saved gift — deleted if beaten
    replaced: false,          // has the original existingRow already been beaten once?
    current: { title: g.title, price: Number(g.price) || 0, image: g.image, link: g.link },
    _addedProduct: null,      // the product object in `items` currently representing this cluster (if any)
  }));

  const items = [];
  const removed = [];
  const notes = [];

  for (const p of products) {
    const match = findBestClusterMatch(p, clusters);

    if (!match) {
      // Brand new identity — becomes its own cluster so later items in this
      // same import can still be recognised as duplicates of IT too.
      const cluster = {
        existingRow: null,
        replaced: false,
        current: { title: p.title, price: Number(p.price) || 0, image: p.image, link: p.link },
        _addedProduct: p,
      };
      clusters.push(cluster);
      items.push(p);
      continue;
    }

    const cluster = match.cluster;
    const oldPrice = cluster.current.price;
    const newPrice = Number(p.price) || 0;

    if (newPrice > 0 && (oldPrice === 0 || newPrice < oldPrice)) {
      // This find is cheaper than whatever currently represents this identity.
      if (cluster.existingRow && !cluster.replaced) {
        removed.push(cluster.existingRow); // first time this saved gift has been beaten
        cluster.replaced = true;
      } else if (cluster._addedProduct) {
        // A cheaper duplicate of something we already queued to add THIS run.
        const idx = items.indexOf(cluster._addedProduct);
        if (idx !== -1) items.splice(idx, 1);
      }

      notes.push({
        action: 'replaced',
        title: p.title || cluster.current.title,
        oldPrice,
        newPrice,
        matchedBy: match.reason,
      });

      cluster.current = {
        title: p.title,
        price: newPrice,
        image: p.image || cluster.current.image,
        link: p.link || cluster.current.link,
      };
      cluster._addedProduct = p;
      items.push(p);
    } else {
      // The cluster's current best is already cheaper (or this find has no price) — skip it.
      notes.push({
        action: 'kept-existing',
        title: cluster.current.title,
        oldPrice,
        newPrice,
        matchedBy: match.reason,
      });
    }
  }

  return { items, removed, notes };
}

/**
 * @param {Array} found         products scraped from the file/urls
 * @param {Array} existingGifts [{ id, link, title, price, image }] already saved
 * @returns {{ items, duplicatesSkipped, removed, notes, failed }}
 */
export function reconcile(found, existingGifts = []) {
  if (!found.length) {
    throw new Error(
      'No products found in that file. Make sure you saved the cart page itself (Ctrl+S → "Webpage, Complete").'
    );
  }

  const { items, removed, notes } = resolveAgainstExisting(found, existingGifts);
  const duplicatesSkipped = notes.filter((n) => n.action === 'kept-existing').length;

  return { items, duplicatesSkipped, removed, notes, failed: 0 };
}