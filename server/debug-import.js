// Shows exactly what the wishlist import produces, so we can see why the
// rating rows aren't behaving. Run from the server folder:
//   node debug-import.js "https://www.takealot.com/wishlist/shared/1:761a49830ff6472f8e184ad0b7a65d90"

import { importWishlist } from './wishlist.js';

const link =
  process.argv[2] ||
  'https://www.takealot.com/wishlist/shared/1:761a49830ff6472f8e184ad0b7a65d90';

const id = (link.match(/\/wishlist\/shared\/([^/?#]+)/i) || [])[1];
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

console.log('=== 1. RAW wishlist response (page 1) ===\n');
const raw = await fetch(
  `https://api.takealot.com/rest/v-1-17-0/customers/wishlists/${encodeURIComponent(id)}?page=1`,
  { headers: { 'User-Agent': UA, Accept: 'application/json' } }
);
console.log('status:', raw.status);
const text = await raw.text();
console.log(text.slice(0, 3000));

console.log('\n\n=== 2. What importWishlist() produced ===\n');
try {
  const result = await importWishlist(link, []);
  console.log('duplicatesSkipped:', result.duplicatesSkipped);
  console.log('failed:', result.failed);
  console.log('items:', result.items.length);
  console.log('');
  result.items.forEach((it, i) => {
    console.log(`  [${i}] plid=${JSON.stringify(it.plid)}  title=${JSON.stringify((it.title || '').slice(0, 45))}  price=${it.price}`);
  });

  // The two things that would break per-row rating:
  const missing = result.items.filter((i) => !i.plid).length;
  const plids = result.items.map((i) => i.plid);
  const dupes = plids.length - new Set(plids).size;

  console.log('\n--- diagnosis ---');
  console.log(missing ? `❌ ${missing} item(s) have NO plid` : '✅ every item has a plid');
  console.log(dupes ? `❌ ${dupes} DUPLICATE plid(s) — rows would share a key` : '✅ all plids unique');
} catch (e) {
  console.log('ERROR:', e.message);
}
