// Run this on YOUR saved cart file to see exactly what we extract:
//   node inspect-html.js "C:\path\to\Your Shopping Cart - Sony Music South Africa.html"
import { readFileSync } from 'fs';
import { productsFromHtml } from './importers.js';

const path = process.argv[2];
if (!path) { console.log('Usage: node inspect-html.js <file.html>'); process.exit(1); }

const html = readFileSync(path, 'utf8');
console.log('file size:', html.length.toLocaleString(), 'chars\n');

const products = productsFromHtml(html);
console.log(`Found ${products.length} product(s):\n`);
products.forEach((p, i) => {
  console.log(`[${i}] ${p.title}`);
  console.log(`    price: ${p.price || '(none)'}`);
  console.log(`    link:  ${p.link || '(none)'}`);
  console.log(`    image: ${p.image ? p.image.slice(0, 70) : '(none)'}\n`);
});

if (!products.length) {
  console.log('Nothing found. Which signals does the file contain?');
  console.log('  JSON-LD:    ', /application\/ld\+json/i.test(html) ? 'yes' : 'no');
  console.log('  microdata:  ', /schema\.org\/Product/i.test(html) ? 'yes' : 'no');
  console.log('  "price" :   ', /price/i.test(html) ? 'yes' : 'no');
  console.log('  Shopify:    ', /cdn\.shopify|Shopify\./i.test(html) ? 'yes' : 'no');
  console.log('\nPaste this output to me and I will add a handler for it.');
}
