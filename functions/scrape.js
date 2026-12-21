// Fetches a URL and extracts title / image / price for a gift preview.
// No dependencies — Node 22 has global fetch.
//
// Strategy, in order:
//   1. Site-specific handler (Takealot ships a JS-rendered shell, so its raw
//      HTML only contains a generic homepage title — we must use its JSON API).
//   2. JSON-LD Product schema embedded in the HTML.
//   3. Open Graph / Twitter meta tags.
//   4. <title> as a last resort.
//
// Any price found in a non-ZAR currency is converted to ZAR before being
// returned, via convertToZAR() — see currency.js.

import { convertToZAR } from './currency.js';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

function decodeEntities(s = '') {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(d))
    .trim();
}

function meta(html, keys) {
  const tags = html.match(/<meta\s+[^>]*>/gi) || [];
  for (const key of keys) {
    for (const tag of tags) {
      const isMatch = new RegExp(
        `(?:property|name|itemprop)\\s*=\\s*["']${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["']`,
        'i'
      ).test(tag);
      if (!isMatch) continue;
      const c = tag.match(/content\s*=\s*["']([^"']*)["']/i);
      if (c && c[1].trim()) return decodeEntities(c[1]);
    }
  }
  return '';
}

function absolutize(url, base) {
  if (!url) return '';
  try {
    return new URL(url, base).href;
  } catch {
    return '';
  }
}

function toPrice(raw) {
  if (raw == null || raw === '') return null;
  if (typeof raw === 'number') return raw > 0 ? raw : null;
  // Strip currency symbols/spaces; drop thousands separators; normalise decimal comma.
  const cleaned = String(raw)
    .replace(/[^0-9.,]/g, '')
    .replace(/,(?=\d{3}\b)/g, '')
    .replace(',', '.');
  const n = parseFloat(cleaned);
  return Number.isFinite(n) && n > 0 ? n : null;
}

async function getText(url, opts = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10000);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      redirect: 'follow',
      headers: {
        'User-Agent': UA,
        Accept: opts.json ? 'application/json' : 'text/html,application/xhtml+xml',
        'Accept-Language': 'en-ZA,en;q=0.9',
      },
    });
    const body = await res.text();
    return { ok: res.ok, status: res.status, body, ctype: res.headers.get('content-type') || '' };
  } finally {
    clearTimeout(timer);
  }
}

/* --------------------------- Takealot (JSON API) -------------------------- */
// Takealot product URLs end in /PLID<digits>. The page itself is rendered by
// JavaScript, so scraping its HTML yields the site's generic homepage title.
// Their public product-details endpoint returns the real data.
function takealotPlid(url) {
  const m = url.pathname.match(/\/PLID(\d+)/i) || url.search.match(/[?&]plId=(\d+)/i);
  return m ? m[1] : null;
}

function pickTakealotImage(gallery) {
  if (!gallery) return '';
  // Gallery shape varies; prefer the largest listed variant.
  const arr = Array.isArray(gallery) ? gallery : gallery.images || gallery.urls || [];
  const first = arr[0];
  if (!first) return '';
  let u = typeof first === 'string' ? first : first.url || first.src || '';
  // Takealot templates sizes into the path, e.g. .../pdpxl.file → bump to a big one.
  u = u.replace(/\{size\}/gi, 'zoom');
  return u;
}

async function scrapeTakealot(url) {
  const plid = takealotPlid(url);
  if (!plid) return null;

  const endpoint = `https://api.takealot.com/rest/v-1-11-0/product-details/PLID${plid}?platform=desktop`;
  let res;
  try {
    res = await getText(endpoint, { json: true });
  } catch {
    return null; // network/timeout → let the generic path try
  }
  if (!res.ok) return null;

  let data;
  try {
    data = JSON.parse(res.body);
  } catch {
    return null;
  }

  // The payload nests things differently across versions — probe defensively.
  const core = data.product_information || data.core || data || {};
  const buybox = data.buybox || data.buy_box || {};

  const title =
    data.title ||
    core.title ||
    core.product_title ||
    (data.breadcrumbs && data.breadcrumbs.at?.(-1)?.name) ||
    '';

  // Takealot nests the real price in buybox.items[] — prefer the selected item.
  const items = Array.isArray(buybox.items) ? buybox.items : [];
  const selected = items.find((i) => i.is_selected) || items[0] || {};

  const price = toPrice(
    selected.price ??
      selected.listing_price ??
      selected.pretty_price ??   // "R 779" — toPrice() strips the symbol
      buybox.prices?.[0] ??
      buybox.price ??
      data.price ??
      null
  );

  const image =
    pickTakealotImage(data.gallery) ||
    pickTakealotImage(core.gallery) ||
    data.cover_image ||
    '';

  if (!title && !price && !image) return null; // shape changed — fall back

  // Takealot is ZAR-only — no conversion needed.
  return {
    title: String(title).slice(0, 200),
    image: absolutize(image, url.href),
    price,
    currency: 'ZAR',
    originalPrice: null,
    originalCurrency: null,
    siteName: 'Takealot',
    link: url.href,
  };
}

/* ------------------------------- JSON-LD --------------------------------- */
function fromJsonLd(html) {
  const out = {};
  const blocks = html.match(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi) || [];
  for (const block of blocks) {
    const raw = block.replace(/<script[^>]*>|<\/script>/gi, '').trim();
    let data;
    try {
      data = JSON.parse(raw);
    } catch {
      continue;
    }
    const nodes = Array.isArray(data) ? data : [data, ...(data['@graph'] || [])];
    for (const n of nodes) {
      if (!n || typeof n !== 'object') continue;
      if (!/product/i.test(String(n['@type'] || ''))) continue;
      if (!out.title && n.name) out.title = String(n.name);
      if (!out.image) {
        const img = Array.isArray(n.image) ? n.image[0] : n.image;
        if (img) out.image = typeof img === 'string' ? img : img.url || '';
      }
      const offers = Array.isArray(n.offers) ? n.offers[0] : n.offers;
      if (!out.price && offers?.price != null) out.price = String(offers.price);
      if (!out.currency && offers?.priceCurrency) out.currency = String(offers.priceCurrency);
    }
  }
  return out;
}

/* -------------------------------- Main ----------------------------------- */
export async function scrapeLink(target) {
  let url;
  try {
    url = new URL(target);
    if (!/^https?:$/.test(url.protocol)) throw new Error('bad protocol');
  } catch {
    throw new Error('Please enter a valid http(s) link.');
  }

  // 1. Site-specific handlers first.
  if (/(^|\.)takealot\.com$/i.test(url.hostname)) {
    const t = await scrapeTakealot(url);
    if (t) return t;
    // else fall through to generic — and it'll likely return a poor title,
    // which the caller surfaces so the user can correct it.
  }

  // 2. Generic: fetch the HTML.
  let res;
  try {
    res = await getText(url.href);
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('That site took too long to respond.');
    throw new Error('Could not reach that link.');
  }
  if (!res.ok) throw new Error(`Site returned ${res.status}`);
  if (!res.ctype.includes('html')) throw new Error('That link is not a web page.');

  const html = res.body.slice(0, 800_000);
  const ld = fromJsonLd(html);

  const title =
    ld.title ||
    meta(html, ['og:title', 'twitter:title']) ||
    decodeEntities((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '');

  const image = absolutize(
    ld.image || meta(html, ['og:image:secure_url', 'og:image', 'twitter:image', 'twitter:image:src']),
    url.href
  );

  const price = toPrice(
    ld.price || meta(html, ['product:price:amount', 'og:price:amount', 'twitter:data1', 'price'])
  );

  const currency =
    ld.currency || meta(html, ['product:price:currency', 'og:price:currency']) || '';
  const siteName = meta(html, ['og:site_name']) || url.hostname.replace(/^www\./, '');

  // Convert to ZAR if this product's price came in a foreign currency.
  // originalPrice/originalCurrency are kept so the UI can show
  // "≈ R450 (was $25 USD)" if it wants to.
  let finalPrice = price;
  let originalPrice = null;
  let originalCurrency = null;
  if (price && currency && currency.toUpperCase() !== 'ZAR') {
    finalPrice = await convertToZAR(price, currency);
    originalPrice = price;
    originalCurrency = currency.toUpperCase();
  }

  return {
    title: (title || '').slice(0, 200),
    image,
    price: finalPrice,
    currency: 'ZAR',
    originalPrice,
    originalCurrency,
    siteName,
    link: url.href,
  };
}