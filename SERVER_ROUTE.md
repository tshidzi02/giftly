// ============================================================
// ADD TO: server/index.js
// ============================================================

// 1) At the TOP of the file, with the other imports:
import { scrapeLink } from './scrape.js';


// 2) Anywhere among the other routes (e.g. just above the Gifts API section):

/* --------------------------- Link preview (scrape) ----------------------- */
// Paste a product URL -> pull back title, image and price from the page's
// Open Graph / JSON-LD tags. Best-effort: fields the site doesn't publish
// come back empty and the receiver just fills them in by hand.
app.post('/api/gifts/preview', requireReceiver, async (req, res) => {
  const { link } = req.body;
  if (!link) return res.status(400).json({ error: 'Link required' });
  try {
    const data = await scrapeLink(link);
    res.json(data);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});
