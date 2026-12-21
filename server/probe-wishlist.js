// Finds the Takealot shared-wishlist endpoint by trying likely URLs.
// Run:  node server/probe-wishlist.js "<your shared wishlist url>"
//
// Whatever comes back 200 with JSON is the one we need. Paste the output to me.

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

const input =
  process.argv[2] ||
  'https://www.takealot.com/wishlist/shared/1:761a49830ff6472f8e184ad0b7a65d90';

const m = input.match(/\/wishlist\/shared\/([^/?#]+)/i);
if (!m) {
  console.log('Could not find a wishlist id in that URL.');
  process.exit(1);
}
const id = decodeURIComponent(m[1]);
console.log('wishlist id:', id, '\n');

const V = 'v-1-11-0';
const candidates = [
  `https://api.takealot.com/rest/${V}/wishlist/shared/${id}`,
  `https://api.takealot.com/rest/${V}/wishlists/shared/${id}`,
  `https://api.takealot.com/rest/${V}/wishlist/shared/${encodeURIComponent(id)}`,
  `https://api.takealot.com/rest/${V}/wishlist/shared?id=${encodeURIComponent(id)}`,
  `https://api.takealot.com/rest/${V}/wishlist-shared/${id}`,
  `https://api.takealot.com/rest/${V}/lists/shared/${id}`,
  `https://api.takealot.com/rest/${V}/wishlist/shared/${id}?platform=desktop`,
];

for (const url of candidates) {
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
    const ct = r.headers.get('content-type') || '';
    const body = await r.text();
    const tag = r.status === 200 && ct.includes('json') ? '✅ HIT' : '  --';
    console.log(`${tag}  ${r.status}  ${url}`);
    if (r.status === 200 && ct.includes('json')) {
      console.log('\n----- RESPONSE (first 2500 chars) -----');
      console.log(body.slice(0, 2500));
      console.log('\n---------------------------------------');
      break;
    }
  } catch (e) {
    console.log(`  ERR  ${e.message.slice(0, 50)}  ${url}`);
  }
}

console.log(`
If nothing hit, do this instead — it takes 30 seconds:
  1. Open the shared wishlist in Chrome.
  2. F12 -> Network tab -> filter "Fetch/XHR".
  3. Reload the page.
  4. Find the request that returns the product list (look for one with your
     items in the JSON preview).
  5. Right-click it -> Copy -> Copy link address.
  6. Paste that URL to me.
`);
