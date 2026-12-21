// Imports every product from a shared Takealot wishlist.
//
// Dedupe strategy, in two layers:
//   1. Within the wishlist itself: key on PLID (Takealot's product id), NOT
//      title. The same product can appear twice with slightly different
//      names, and two genuinely different products can share a title.
//   2. Against gifts already saved — including gifts imported from OTHER
//      stores — using resolveAgainstExisting() from importers.js, which
//      matches by link, then by Takealot product id, then by title
//      similarity, and keeps whichever price is cheaper.
//
// RELIABILITY, layer 1 — rate limiting: fetching many product-detail requests
// back-to-back with zero pause looks like scraping and gets throttled. So
// there's a short pause between batches and a retry-with-backoff per item.
//
// RELIABILITY, layer 2 — API version drift: this is an UNDOCUMENTED internal
// API (what takealot.com's own frontend calls, not a public API), and
// Takealot bumps its version number periodically with no notice. If the
// hardcoded product-details version goes stale, EVERY product 404s at once —
// that looks identical to "the whole wishlist failed" and is easy to
// mistake for something else. So instead of a single hardcoded version, a
// short list of candidates is tried; whichever one actually returns data is
// cached and reused for every other product in the run.

import { resolveAgainstExisting } from './importers.js';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

// Wishlist lives on v-1-17-0 (confirmed working). Product-details has drifted
// before (was v-1-11-0) — see the version-fallback logic below instead of
// relying on a single hardcoded value.
const API_WISHLIST = 'https://api.takealot.com/rest/v-1-17-0';
const PRODUCT_API_BASE = 'https://api.takealot.com/rest';

// Ordered oldest→newest around the last known-good version. If you check the
// browser's Network tab on an actual Takealot product page and find the real
// current version, move it to the FRONT of this list so it's tried first.
const PRODUCT_API_VERSION_CANDIDATES = [
  'v-1-11-0', 'v-1-12-0', 'v-1-13-0', 'v-1-14-0', 'v-1-15-0',
  'v-1-16-0', 'v-1-17-0', 'v-1-18-0', 'v-1-19-0', 'v-1-20-0',
];

// Remembered for the lifetime of this server process once discovered, so we
// don't re-probe every version for every single product.
let cachedProductApiVersion = null;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function getJson(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { 'User-Agent': UA, Accept: 'application/json' },
    });
    if (!res.ok) {
      const err = new Error(`Takealot returned ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

export function wishlistId(link) {
  const m = String(link).match(/\/wishlist\/shared\/([^/?#]+)/i);
  return m ? decodeURIComponent(m[1]) : null;
}

// Collect product ids from the wishlist payload.
//
// IMPORTANT: the payload is full of *other* numeric ids — customer_id, tsin,
// seller_id, category_id, sku, department_id. Harvesting every number produced
// dozens of bogus ids that then failed the product lookup ("39 items couldn't
// be read"). So we only accept ids that are explicitly product ids.
function harvestPlids(node, found = new Set(), depth = 0) {
  if (!node || depth > 10) return found;

  if (Array.isArray(node)) {
    for (const n of node) harvestPlids(n, found, depth + 1);
    return found;
  }
  if (typeof node !== 'object') return found;

  for (const [k, v] of Object.entries(node)) {
    // 1. Explicit product-id keys ONLY. Note `id` alone is deliberately excluded:
    //    it collides with list ids, seller ids, etc.
    if (/^(plid|product_id|productId)$/i.test(k)) {
      const n = String(v).replace(/^PLID/i, '');
      if (/^\d+$/.test(n)) found.add(n);
    }

    // 2. A PLID embedded in a product URL — the most reliable signal there is.
    if (typeof v === 'string') {
      const m = v.match(/PLID(\d+)/i);
      if (m) found.add(m[1]);
    }

    harvestPlids(v, found, depth + 1);
  }
  return found;
}

/**
 * Resolve a shared wishlist URL into a list of PLIDs.
 *
 * Real endpoint (confirmed from the browser's Network tab):
 *   GET /rest/v-1-17-0/customers/wishlists/{id}?page=N
 * It is PAGINATED — we must walk every page or long lists get truncated.
 */
async function fetchWishlistPlids(id) {
  const plids = [];
  const seen = new Set();
  let page = 1;
  const MAX_PAGES = 25; // safety valve

  while (page <= MAX_PAGES) {
    const url = `${API_WISHLIST}/customers/wishlists/${encodeURIComponent(id)}?page=${page}`;

    let data;
    try {
      data = await getJson(url);
    } catch (e) {
      if (page === 1) {
        throw new Error(
          'Could not read that wishlist. Make sure it is shared publicly, then try again.'
        );
      }
      break; // a later page failed — keep what we already have
    }

    const before = seen.size;
    for (const p of harvestPlids(data)) {
      if (!seen.has(p)) {
        seen.add(p);
        plids.push(p);
      }
    }

    // Stop when a page adds nothing new (end of list, or the API is echoing).
    if (seen.size === before) break;

    // Respect an explicit page count if the payload gives us one.
    const totalPages =
      data?.pagination?.num_pages ??
      data?.pagination?.total_pages ??
      data?.num_pages ??
      null;
    if (totalPages && page >= Number(totalPages)) break;

    page++;
  }

  if (!plids.length) {
    throw new Error('That wishlist appears to be empty, or it is not shared publicly.');
  }
  return plids;
}

/**
 * Fetch a product's raw JSON, trying API version candidates until one works.
 * Once a version succeeds, it's cached and tried FIRST for every subsequent
 * call — so this only pays the "try several versions" cost once per run,
 * not once per product.
 */
async function fetchProductJsonAnyVersion(plid) {
  const order = cachedProductApiVersion
    ? [cachedProductApiVersion, ...PRODUCT_API_VERSION_CANDIDATES.filter((v) => v !== cachedProductApiVersion)]
    : PRODUCT_API_VERSION_CANDIDATES;

  let lastErr;
  for (const version of order) {
    try {
      const data = await getJson(`${PRODUCT_API_BASE}/${version}/product-details/PLID${plid}?platform=desktop`);
      if (version !== cachedProductApiVersion) {
        console.log(`[wishlist import] product-details API version in use: ${version}`);
        cachedProductApiVersion = version;
      }
      return data;
    } catch (e) {
      lastErr = e;
      // A 404 might just mean THIS version is wrong — keep trying others.
      // Any other error (timeout, 500, network) is a real problem, not a
      // version mismatch, so surface it immediately instead of masking it.
      if (e.status !== 404) throw e;
    }
  }
  lastErr.allVersionsFailed = true;
  throw lastErr;
}

/** Fetch one product's details by PLID. Throws with a descriptive message on failure. */
async function fetchProduct(plid) {
  const data = await fetchProductJsonAnyVersion(plid);

  const buybox = data.buybox || {};
  const items = Array.isArray(buybox.items) ? buybox.items : [];
  const selected = items.find((i) => i.is_selected) || items[0] || {};

  const rawPrice = selected.price ?? selected.listing_price ?? null;
  const price = Number.isFinite(Number(rawPrice)) && Number(rawPrice) > 0 ? Number(rawPrice) : 0;

  const gallery = data.gallery || data.core?.gallery || {};
  const imgs = Array.isArray(gallery) ? gallery : gallery.images || gallery.urls || [];
  let image = typeof imgs[0] === 'string' ? imgs[0] : imgs[0]?.url || data.cover_image || '';
  image = String(image).replace(/\{size\}/gi, 'zoom');

  const title = String(data.title || data.core?.title || '').slice(0, 200);
  if (!title) {
    const err = new Error('No title in response (likely delisted or out of stock)');
    err.plid = plid;
    throw err;
  }

  return {
    plid: String(plid),
    title,
    price,
    image,
    link:
      data.desktop_href ||
      `https://www.takealot.com/x/PLID${plid}`,
  };
}

/**
 * Fetch one product, retrying on rate limits/timeouts/transient errors
 * before giving up. If every API version candidate 404s, that's a genuine
 * "this endpoint has moved" situation — retrying won't fix it, so it fails
 * fast instead of wasting three rounds of retries per product.
 */
async function fetchProductWithRetry(plid, attempts = 3) {
  let lastErr;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      return await fetchProduct(plid);
    } catch (e) {
      lastErr = e;
      if (e.status === 404 || e.allVersionsFailed) break; // not transient — retrying won't help
      if (attempt < attempts) await sleep(400 * attempt); // 400ms, then 800ms
    }
  }
  lastErr.plid = plid;
  throw lastErr;
}

/**
 * Import a shared wishlist.
 * @param {string} link          shared wishlist URL
 * @param {Array}  existingGifts [{ id, link, title, price, image }] already
 *                                saved — from ANY store, not just Takealot
 * @returns {{ items, duplicatesSkipped, failed, removed, notes, failedSample }}
 */
export async function importWishlist(link, existingGifts = []) {
  const id = wishlistId(link);
  if (!id) throw new Error('That does not look like a shared Takealot wishlist link.');

  const plids = await fetchWishlistPlids(id);

  // Dedupe within the wishlist itself only (the same product listed twice in
  // one wishlist). Whether something is ALREADY in the registry is decided
  // later, once we know its price, so we can pick the cheaper version.
  const unique = [];
  const seen = new Set();
  let duplicatesSkipped = 0;

  for (const p of plids) {
    if (seen.has(p)) { duplicatesSkipped++; continue; } // dupe inside the list
    seen.add(p);
    unique.push(p);
  }

  // Fetch details in small batches, with a pause between batches — firing
  // dozens of requests back-to-back with no gap is what gets rate limited.
  const found = [];
  let failed = 0;
  const failedSample = []; // a few real reasons, for the server console / UI
  const BATCH = 4;
  const BATCH_PAUSE_MS = 350;

  for (let i = 0; i < unique.length; i += BATCH) {
    const chunk = unique.slice(i, i + BATCH);
    const results = await Promise.allSettled(chunk.map((p) => fetchProductWithRetry(p)));

    for (const r of results) {
      if (r.status === 'fulfilled') {
        found.push(r.value);
      } else {
        failed++;
        const reason = r.reason?.message || String(r.reason);
        const plid = r.reason?.plid || '?';
        console.error(`[wishlist import] PLID ${plid} failed: ${reason}`);
        if (failedSample.length < 5) failedSample.push({ plid, reason });
      }
    }

    if (i + BATCH < unique.length) await sleep(BATCH_PAUSE_MS);
  }

  // Compare against everything already saved — including gifts imported from
  // OTHER stores — and resolve any duplicates by keeping the cheaper one.
  const { items, removed, notes } = resolveAgainstExisting(found, existingGifts);

  return { items, duplicatesSkipped, failed, removed, notes, failedSample };
}