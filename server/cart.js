// Parses a saved shopping-cart HTML page into gift items.
//
// Works with Shopify carts (Sony Music SA, and most Shopify stores share the
// same `cart-item__*` class names). Falls back to JSON-LD and generic patterns
// for other stores.
//
// Dedupe rule (as requested): the same product appearing more than once is
// added ONCE, at the CHEAPEST price seen.

function decodeEntities(s = '') {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(d))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .trim();
}

const stripTags = (s = '') => decodeEntities(s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '));

/** "R 519.95" / "R1,299.00" / "$45" -> 519.95 */
function parsePrice(raw) {
  if (raw == null) return null;
  const cleaned = String(raw)
    .replace(/[^\d.,]/g, '')
    .replace(/,(?=\d{3}\b)/g, '') // thousands separator
    .replace(',', '.');           // decimal comma
  const n = parseFloat(cleaned);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Protocol-relative and root-relative URLs -> absolute. */
function absolutize(url, origin) {
  if (!url) return '';
  const u = String(url).trim();
  if (u.startsWith('//')) return 'https:' + u;
  if (/^https?:\/\//i.test(u)) return u;
  if (u.startsWith('/') && origin) return origin.replace(/\/$/, '') + u;
  return u;
}

/** Shopify serves sized thumbnails (_300x). Ask for a bigger one. */
function upsizeShopifyImage(url) {
  return String(url).replace(/_(\d{2,4})x(\d{2,4})?(?=\.[a-z]+)/i, '_800x');
}

/** Work out the store's origin so relative links resolve. */
function findOrigin(html) {
  const canonical = html.match(/<link[^>]+rel=["']canonical["'][^>]+href=["'](https?:\/\/[^"'/]+)/i);
  if (canonical) return canonical[1];
  const ogUrl = html.match(/property=["']og:url["'][^>]+content=["'](https?:\/\/[^"'/]+)/i);
  if (ogUrl) return ogUrl[1];
  const anyCdn = html.match(/\/\/([a-z0-9.-]+\.myshopify\.com|[a-z0-9.-]+)\/cdn\/shop\//i);
  if (anyCdn) return 'https://' + anyCdn[1];
  return '';
}

/**
 * Split the page into per-item chunks, then pull fields out of each chunk.
 * Chunking matters: it keeps each product's price tied to that product, rather
 * than collecting all titles and all prices separately and zipping them (which
 * silently misaligns the moment one item lacks a price).
 */
function shopifyItems(html, origin) {
  // Each cart row starts at a cart-item__media block.
  const chunks = html.split(/(?=<[^>]*class="[^"]*cart-item__media)/i).slice(1);
  const items = [];

  for (const chunk of chunks) {
    // Link + variant (our dedupe key)
    const hrefM = chunk.match(/href=["'](\/products\/[^"']+)["']/i);
    const href = hrefM ? decodeEntities(hrefM[1]) : '';
    const variantM = href.match(/[?&]variant=(\d+)/i);
    const slugM = href.match(/\/products\/([^?#"']+)/i);

    // Title
    const nameM =
      chunk.match(/class=["'][^"']*cart-item__name[^"']*["'][^>]*>([\s\S]*?)<\/a>/i) ||
      chunk.match(/class=["'][^"']*cart-item__name[^"']*["'][^>]*>([\s\S]*?)<\//i);
    const title = nameM ? stripTags(nameM[1]) : '';

    // Image
    const imgM = chunk.match(/<img[^>]+src=["']([^"']+)["']/i);
    let image = imgM ? absolutize(decodeEntities(imgM[1]), origin) : '';
    if (image) image = upsizeShopifyImage(image);

    // Price — take the FIRST price inside this chunk (line price, not the total)
    const priceM =
      chunk.match(/class=["'][^"']*price[^"']*["'][^>]*>([\s\S]*?)<\/span>/i) ||
      chunk.match(/([A-Z]{0,3}\s?[R$€£]\s?[\d.,]+)/);
    const price = priceM ? parsePrice(stripTags(priceM[1])) : null;

    if (!title) continue;

    items.push({
      key: variantM ? `v:${variantM[1]}` : slugM ? `s:${slugM[1]}` : `t:${title.toLowerCase()}`,
      title: title.slice(0, 200),
      link: absolutize(href, origin),
      image,
      price: price ?? 0,
    });
  }
  return items;
}

/** Fallback: JSON-LD ItemList / Product entries. */
function jsonLdItems(html, origin) {
  const out = [];
  const blocks = html.match(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi) || [];
  for (const b of blocks) {
    let data;
    try {
      data = JSON.parse(b.replace(/<script[^>]*>|<\/script>/gi, '').trim());
    } catch {
      continue;
    }
    const nodes = Array.isArray(data) ? data : [data, ...(data['@graph'] || [])];
    for (const n of nodes) {
      if (!n || typeof n !== 'object') continue;
      if (!/product/i.test(String(n['@type'] || ''))) continue;
      const offers = Array.isArray(n.offers) ? n.offers[0] : n.offers;
      const img = Array.isArray(n.image) ? n.image[0] : n.image;
      const title = String(n.name || '').trim();
      if (!title) continue;
      out.push({
        key: `t:${title.toLowerCase()}`,
        title: title.slice(0, 200),
        link: absolutize(n.url || offers?.url || '', origin),
        image: absolutize(typeof img === 'string' ? img : img?.url || '', origin),
        price: parsePrice(offers?.price) ?? 0,
      });
    }
  }
  return out;
}

/**
 * Parse a cart HTML page.
 * @param {string} html          the uploaded file's contents
 * @param {string[]} existingLinks links already saved in the registry
 */
export function parseCartHtml(html, existingLinks = []) {
  if (!html || html.length < 50) throw new Error('That file looks empty.');

  const origin = findOrigin(html);

  let found = shopifyItems(html, origin);
  if (!found.length) found = jsonLdItems(html, origin);

  if (!found.length) {
    throw new Error(
      'No products found in that page. Save the cart page itself (Ctrl+S → "Webpage, Complete") and upload the .html file.'
    );
  }

  // --- Dedupe, cheapest wins -------------------------------------------------
  // Two products are "the same" if they share a variant id (best), else a
  // product slug, else a title. When they collide, keep the cheaper price —
  // but keep any image/link we already had if the cheaper row lacks one.
  const byKey = new Map();
  let duplicatesMerged = 0;

  for (const item of found) {
    const prev = byKey.get(item.key);
    if (!prev) {
      byKey.set(item.key, item);
      continue;
    }
    duplicatesMerged++;

    const prevPrice = prev.price > 0 ? prev.price : Infinity;
    const thisPrice = item.price > 0 ? item.price : Infinity;

    if (thisPrice < prevPrice) {
      // Cheaper wins, but don't lose data the cheaper row happens to be missing.
      byKey.set(item.key, {
        ...item,
        image: item.image || prev.image,
        link: item.link || prev.link,
      });
    } else {
      prev.image = prev.image || item.image;
      prev.link = prev.link || item.link;
    }
  }

  // --- Skip anything already in the registry ---------------------------------
  const haveVariants = new Set();
  const haveSlugs = new Set();
  for (const l of existingLinks) {
    const s = String(l || '');
    const v = s.match(/[?&]variant=(\d+)/i);
    if (v) haveVariants.add(v[1]);
    const sl = s.match(/\/products\/([^?#]+)/i);
    if (sl) haveSlugs.add(sl[1]);
  }

  const items = [];
  let alreadyInRegistry = 0;

  for (const it of byKey.values()) {
    const v = (it.link.match(/[?&]variant=(\d+)/i) || [])[1];
    const sl = (it.link.match(/\/products\/([^?#]+)/i) || [])[1];
    if ((v && haveVariants.has(v)) || (sl && haveSlugs.has(sl))) {
      alreadyInRegistry++;
      continue;
    }
    items.push(it);
  }

  return {
    items,
    duplicatesMerged,     // same product twice in the cart → merged at cheapest
    alreadyInRegistry,    // already saved previously → skipped
  };
}
