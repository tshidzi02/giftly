// Diagnostic: run this on YOUR machine to see what Takealot actually returns.
//   node server/check-takealot.js
import { scrapeLink } from './scrape.js';

const URL_TO_TEST =
  process.argv[2] ||
  'https://www.takealot.com/solange-when-i-get-home-vinyl-lp-2019-album-tracklist-soul-r-b/PLID100160399';

console.log('Testing:', URL_TO_TEST, '\n');
try {
  const d = await scrapeLink(URL_TO_TEST);
  console.log('title:   ', d.title || '(none)');
  console.log('price:   ', d.price ?? '(none)', d.currency);
  console.log('image:   ', d.image || '(none)');
  console.log('siteName:', d.siteName);
  console.log('\nExpected: "Solange - When I Get Home [Vinyl LP]..." / 779 / an image URL');
} catch (e) {
  console.log('ERROR:', e.message);
}

// Raw API peek — shows the real JSON shape if the above came back wrong.
const m = URL_TO_TEST.match(/PLID(\d+)/i);
if (m) {
  const api = `https://api.takealot.com/rest/v-1-11-0/product-details/PLID${m[1]}?platform=desktop`;
  console.log('\n--- raw API response (first 1500 chars) ---');
  try {
    const r = await fetch(api, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0 Safari/537.36',
        Accept: 'application/json',
      },
    });
    console.log('status:', r.status);
    const txt = await r.text();
    console.log(txt.slice(0, 1500));
  } catch (e) {
    console.log('fetch failed:', e.message);
  }
}
