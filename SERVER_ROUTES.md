// ============================================================
// REPLACE the import-file route in server/index.js
// (and DELETE the old `import { plidsFrom... } from './importers.js'` line)
// ============================================================

// 1) Top of file:
import { productsFromHtml, productsFromJson, reconcile } from './importers.js';
import { scrapeLink } from './scrape.js';   // you already have this


// 2) Routes:

/* ------------------- Import from HTML / JSON / URL list ------------------- */
app.post('/api/gifts/import-file', requireReceiver, async (req, res) => {
  const { kind, content } = req.body;
  if (!content || !String(content).trim())
    return res.status(400).json({ error: 'Nothing to import' });

  try {
    let found = [];

    if (kind === 'json') {
      found = productsFromJson(content);
    } else if (kind === 'html') {
      found = productsFromHtml(content);
    } else {
      // Pasted URLs: fetch each one and scrape it (works on any store).
      const urls = String(content)
        .split(/\s+/)
        .map((u) => u.trim())
        .filter((u) => /^https?:\/\//i.test(u));
      if (!urls.length) return res.status(400).json({ error: 'No valid links found.' });

      const results = await Promise.allSettled(urls.slice(0, 60).map((u) => scrapeLink(u)));
      found = results
        .filter((r) => r.status === 'fulfilled' && r.value.title)
        .map((r) => ({
          title: r.value.title,
          price: r.value.price || 0,
          image: r.value.image || '',
          link: r.value.link,
        }));
    }

    const existing = db
      .prepare('SELECT id, link, title, price FROM gifts WHERE receiver_uid = ?')
      .all(req.uid);

    res.json(reconcile(found, existing));
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// Apply the cheaper prices found for gifts already in the registry.
app.post('/api/gifts/apply-prices', requireReceiver, (req, res) => {
  const { drops } = req.body;
  if (!Array.isArray(drops) || !drops.length) return res.json({ updated: 0 });

  const stmt = db.prepare('UPDATE gifts SET price = ? WHERE id = ? AND receiver_uid = ?');
  let updated = 0;
  for (const d of drops) {
    const p = Number(d.newPrice);
    if (!Number.isFinite(p) || p <= 0) continue;
    if (stmt.run(p, d.id, req.uid).changes) updated++;
  }
  res.json({ updated });
});
