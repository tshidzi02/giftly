// Currency conversion to ZAR (South African Rand).
// Uses frankfurter.app — free, no API key required, backed by ECB rates.

const rateCache = new Map(); // currency -> { rate, fetchedAt }
const CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour

async function getRateToZAR(fromCurrency) {
  const code = String(fromCurrency || '').toUpperCase();
  if (!code || code === 'ZAR') return 1;

  const cached = rateCache.get(code);
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) return cached.rate;

  const res = await fetch(`https://api.frankfurter.app/latest?from=${code}&to=ZAR`);
  if (!res.ok) throw new Error(`Could not fetch exchange rate for ${code}`);
  const data = await res.json();
  const rate = data?.rates?.ZAR;
  if (!Number.isFinite(rate)) throw new Error(`No ZAR rate returned for ${code}`);

  rateCache.set(code, { rate, fetchedAt: Date.now() });
  return rate;
}

/**
 * Convert a single amount to ZAR.
 * Falls back to returning the original amount if the rate lookup fails,
 * so a flaky exchange-rate API never blocks an import.
 */
export async function convertToZAR(amount, fromCurrency) {
  const code = String(fromCurrency || '').toUpperCase();
  if (!amount || !code || code === 'ZAR') return amount;
  try {
    const rate = await getRateToZAR(code);
    return Math.round(amount * rate * 100) / 100;
  } catch (e) {
    console.error(`[currency] conversion failed for ${code}:`, e.message);
    return amount;
  }
}

/**
 * Convert every product's price to ZAR in place, batching by currency so a
 * 30-item cart spanning 3 currencies makes 3 API calls, not 30.
 *
 * Expects products shaped like { price, currency, ... }. Mutates and
 * returns the same array. Products already in ZAR (or with no currency
 * detected) are left untouched.
 */
export async function convertProductsToZAR(products) {
  const currencies = [...new Set(
    products
      .map((p) => String(p.currency || '').toUpperCase())
      .filter((c) => c && c !== 'ZAR')
  )];

  const rates = {};
  for (const c of currencies) {
    try {
      rates[c] = await getRateToZAR(c);
    } catch (e) {
      console.error(`[currency] skipping ${c}:`, e.message);
    }
  }

  for (const p of products) {
    const code = String(p.currency || '').toUpperCase();
    if (code && code !== 'ZAR' && rates[code] && p.price) {
      p.originalPrice = p.price;
      p.originalCurrency = code;
      p.price = Math.round(p.price * rates[code] * 100) / 100;
      p.currency = 'ZAR';
    }
  }

  return products;
}