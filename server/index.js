import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { customAlphabet } from 'nanoid';
import OpenAI from 'openai';
import db from './db.js';
import { scrapeLink } from './scrape.js';
import { importWishlist } from './wishlist.js';
import { productsFromHtml, productsFromJson, reconcile } from './importers.js';

const app = express();
app.use(cors({ origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173' }));
app.use(express.json({ limit: '8mb' })); // room for base64 images

const PORT = process.env.PORT || 4000;
const FIREBASE_PROJECT_ID = process.env.FIREBASE_PROJECT_ID;
const code6 = customAlphabet('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 6); // no ambiguous chars

const openai = process.env.OPENAI_API_KEY
  ? new OpenAI({ apiKey: process.env.OPENAI_API_KEY })
  : null;

/* ----------------------------- Firebase auth ----------------------------- */
// Verify Firebase ID tokens against Google's public keys. No service account needed.
let cachedKeys = null;
let keysExpiry = 0;

async function getGoogleKeys() {
  if (cachedKeys && Date.now() < keysExpiry) return cachedKeys;
  const res = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
  );
  const cacheControl = res.headers.get('cache-control') || '';
  const maxAge = parseInt((cacheControl.match(/max-age=(\d+)/) || [])[1] || '3600', 10);
  cachedKeys = await res.json();
  keysExpiry = Date.now() + maxAge * 1000;
  return cachedKeys;
}

function b64urlToBuf(s) {
  return Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
}

// Minimal RS256 verification using Node's crypto + the x509 certs Google publishes.
import crypto from 'crypto';
async function verifyFirebaseToken(idToken) {
  const [headerB64, payloadB64, sigB64] = idToken.split('.');
  if (!headerB64 || !payloadB64 || !sigB64) throw new Error('Malformed token');
  const header = JSON.parse(b64urlToBuf(headerB64).toString());
  const payload = JSON.parse(b64urlToBuf(payloadB64).toString());

  const keys = await getGoogleKeys();
  const cert = keys[header.kid];
  if (!cert) throw new Error('Unknown signing key');

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  const ok = verifier.verify(cert, b64urlToBuf(sigB64));
  if (!ok) throw new Error('Bad signature');

  const now = Math.floor(Date.now() / 1000);
  if (payload.exp < now) throw new Error('Token expired');
  if (FIREBASE_PROJECT_ID) {
    if (payload.aud !== FIREBASE_PROJECT_ID) throw new Error('Wrong audience');
    if (payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`)
      throw new Error('Wrong issuer');
  }
  return payload; // contains uid (sub), email, name, picture
}

// Middleware: require a valid receiver (Firebase) token.
async function requireReceiver(req, res, next) {
  try {
    const auth = req.headers.authorization || '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
    if (!token) return res.status(401).json({ error: 'Missing token' });
    const payload = await verifyFirebaseToken(token);
    req.uid = payload.sub;
    req.email = payload.email;
    req.tokenName = payload.name;
    req.tokenPicture = payload.picture;
    next();
  } catch (e) {
    res.status(401).json({ error: 'Invalid token: ' + e.message });
  }
}

/* ------------------------------ Receiver API ----------------------------- */
// Ensure a receiver row exists for this Firebase user (called after login).
app.post('/api/receiver/bootstrap', requireReceiver, (req, res) => {
  const existing = db.prepare('SELECT * FROM receivers WHERE uid = ?').get(req.uid);
  if (!existing) {
    db.prepare(
      'INSERT INTO receivers (uid, email, display_name, profile_image) VALUES (?, ?, ?, ?)'
    ).run(req.uid, req.email, req.tokenName || '', req.tokenPicture || '');
  }
  res.json(db.prepare('SELECT * FROM receivers WHERE uid = ?').get(req.uid));
});

app.get('/api/receiver/me', requireReceiver, (req, res) => {
  res.json(db.prepare('SELECT * FROM receivers WHERE uid = ?').get(req.uid) || null);
});

app.put('/api/receiver/me', requireReceiver, (req, res) => {
  console.log("REQ BODY");
  console.log(JSON.stringify(req.body, null, 2));

  const {
    display_name,
    dob,
    age_turning,
    occasion,
    profile_image,
    welcome_message
  } = req.body;

  const safeWelcome =
    welcome_message == null
      ? null
      : typeof welcome_message === "string"
        ? welcome_message
        : JSON.stringify(welcome_message);

  db.prepare(
    `UPDATE receivers SET
       display_name = COALESCE(?, display_name),
       dob = COALESCE(?, dob),
       age_turning = COALESCE(?, age_turning),
       occasion = COALESCE(?, occasion),
       profile_image = COALESCE(?, profile_image),
       welcome_message = COALESCE(?, welcome_message)
     WHERE uid = ?`
  ).run(
  display_name ?? null,
  dob ?? null,
  age_turning ?? null,
  occasion ?? null,
  profile_image ?? null,
  safeWelcome,
  req.uid
);
  res.json(
    db.prepare('SELECT * FROM receivers WHERE uid = ?').get(req.uid)
  );
});


/* --------------------------- Link preview (scrape) ----------------------- */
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

/* ------------------------------- Gifters API ----------------------------- */
app.get('/api/gifters', requireReceiver, (req, res) => {
  res.json(db.prepare('SELECT * FROM gifters WHERE receiver_uid = ? ORDER BY created_at').all(req.uid));
});

app.post('/api/gifters', requireReceiver, (req, res) => {
  const { name } = req.body;
  if (!name || !name.trim()) return res.status(400).json({ error: 'Name required' });
  let code;
  do { code = code6(); } while (db.prepare('SELECT 1 FROM gifters WHERE code = ?').get(code));
  const info = db
    .prepare('INSERT INTO gifters (receiver_uid, name, code) VALUES (?, ?, ?)')
    .run(req.uid, name.trim(), code);
  res.json(db.prepare('SELECT * FROM gifters WHERE id = ?').get(info.lastInsertRowid));
});

app.delete('/api/gifters/:id', requireReceiver, (req, res) => {
  db.prepare('UPDATE gifts SET claimed_by = NULL WHERE claimed_by = ? AND receiver_uid = ?')
    .run(req.params.id, req.uid);
  db.prepare('DELETE FROM gifters WHERE id = ? AND receiver_uid = ?').run(req.params.id, req.uid);
  res.json({ ok: true });
});

/* -------------------------------- Gifts API ------------------------------ */
// Receiver: full view (includes who claimed).
app.get('/api/gifts', requireReceiver, (req, res) => {
  const rows = db
    .prepare(
      `SELECT g.*, gi.name AS claimed_by_name
         FROM gifts g LEFT JOIN gifters gi ON gi.id = g.claimed_by
        WHERE g.receiver_uid = ? ORDER BY g.created_at`
    )
    .all(req.uid);
  res.json(rows);
});

app.post('/api/gifts', requireReceiver, (req, res) => {
  const { title, link, image, price, rating } = req.body;
  if (!title || !rating) return res.status(400).json({ error: 'Title and rating required' });
  const r = Math.max(1, Math.min(5, parseInt(rating, 10)));
  const info = db
    .prepare(
      'INSERT INTO gifts (receiver_uid, title, link, image, price, rating) VALUES (?, ?, ?, ?, ?, ?)'
    )
    .run(req.uid, title, link || '', image || '', price || 0, r);
  res.json(db.prepare('SELECT * FROM gifts WHERE id = ?').get(info.lastInsertRowid));
});

app.put('/api/gifts/:id', requireReceiver, (req, res) => {
  const existing = db
    .prepare('SELECT * FROM gifts WHERE id = ? AND receiver_uid = ?')
    .get(req.params.id, req.uid);
  if (!existing) return res.status(404).json({ error: 'Gift not found' });

  const { title, link, image, price, rating } = req.body;
  if (!title || !rating) return res.status(400).json({ error: 'Title and rating required' });
  const r = Math.max(1, Math.min(5, parseInt(rating, 10)));

  db.prepare(
    'UPDATE gifts SET title = ?, link = ?, image = ?, price = ?, rating = ? WHERE id = ? AND receiver_uid = ?'
  ).run(title, link || '', image || '', price || 0, r, req.params.id, req.uid);

  res.json(db.prepare('SELECT * FROM gifts WHERE id = ?').get(req.params.id));
});

app.delete('/api/gifts/:id', requireReceiver, (req, res) => {
  db.prepare('DELETE FROM gifts WHERE id = ? AND receiver_uid = ?').run(req.params.id, req.uid);
  res.json({ ok: true });
});

/* --------------------------- Wishlist import ----------------------------- */
// Reads a shared Takealot wishlist and returns its products, resolved against
// what's already in the registry (including gifts from OTHER stores). When
// the same product is found cheaper, the pricier saved gift is deleted right
// here and the deletion is reported back in `removed`/`notes` — nothing is
// saved silently. New items still aren't saved until the receiver rates
// them and posts back via /api/gifts/bulk.
app.post('/api/gifts/import', requireReceiver, async (req, res) => {
  const { link } = req.body;
  if (!link) return res.status(400).json({ error: 'Wishlist link required' });

  try {
    const existing = db
      .prepare('SELECT id, link, title, price, image FROM gifts WHERE receiver_uid = ?')
      .all(req.uid);

    const result = await importWishlist(link, existing);

    // Duplicates were resolved above (cheaper one wins) — apply the deletions now.
    for (const g of result.removed) {
      db.prepare('DELETE FROM gifts WHERE id = ? AND receiver_uid = ?').run(g.id, req.uid);
    }

    res.json(result); // { items, duplicatesSkipped, failed, removed, notes }
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// Save many gifts at once (after the receiver has rated them).
app.post('/api/gifts/bulk', requireReceiver, (req, res) => {
  const { gifts } = req.body;
  if (!Array.isArray(gifts) || !gifts.length)
    return res.status(400).json({ error: 'No gifts to add' });

  // Guard against a double-submit racing in duplicates.
  const existing = new Set(
    db.prepare('SELECT link FROM gifts WHERE receiver_uid = ?')
      .all(req.uid)
      .map((r) => (String(r.link || '').match(/PLID(\d+)/i) || [])[1])
      .filter(Boolean)
  );

  const insert = db.prepare(
    'INSERT INTO gifts (receiver_uid, title, link, image, price, rating) VALUES (?, ?, ?, ?, ?, ?)'
  );

  let added = 0;
  let skipped = 0;
  for (const g of gifts) {
    if (!g.title || !g.rating) continue;
    const plid = (String(g.link || '').match(/PLID(\d+)/i) || [])[1];
    if (plid && existing.has(plid)) { skipped++; continue; }
    if (plid) existing.add(plid);

    const rating = Math.max(1, Math.min(5, parseInt(g.rating, 10)));
    insert.run(req.uid, g.title, g.link || '', g.image || '', Number(g.price) || 0, rating);
    added++;
  }

  res.json({ added, skipped });
});

/* ------------------- Import from HTML / JSON / URL list ------------------- */
// Same auto-resolution as /api/gifts/import above, but for store-agnostic
// sources (saved HTML, a JSON file, or pasted product URLs).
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
      .prepare('SELECT id, link, title, price, image FROM gifts WHERE receiver_uid = ?')
      .all(req.uid);

    const result = reconcile(found, existing);

    // Duplicates were resolved above (cheaper one wins) — apply the deletions now.
    for (const g of result.removed) {
      db.prepare('DELETE FROM gifts WHERE id = ? AND receiver_uid = ?').run(g.id, req.uid);
    }

    res.json(result);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});



/* --------------------------- AI welcome generator ------------------------ */
app.post('/api/welcome/generate', requireReceiver, async (req, res) => {
  const me = db.prepare('SELECT * FROM receivers WHERE uid = ?').get(req.uid);
  if (!me) return res.status(404).json({ error: 'Receiver not found' });

  const prompt = `You are writing warm welcome messages for a gift registry.
Receiver name: ${me.display_name || 'the host'}
Occasion: ${me.occasion || 'birthday'}
Age turning: ${me.age_turning || 'n/a'}
Write 3 distinct short welcome messages (2-4 sentences each) that thank gifters for joining,
welcome them warmly, and mention it's for the ${me.occasion || 'celebration'}.
Return ONLY a JSON array of 3 strings, no extra text.`;

  if (!openai) {
    // Fallback so the app still works before an API key is set.
    const n = me.display_name || 'our host';
    return res.json({
      options: [
        `Welcome, and thank you for joining ${n}'s gift registry! Your presence means the world. Let's make this ${me.occasion || 'celebration'} unforgettable.`,
        `So glad you're here! ${n} is turning ${me.age_turning || 'another wonderful year'} and your kindness helps make it special. Thanks for being part of it.`,
        `Thank you for joining the celebration! Pick a gift below and help make ${n}'s ${me.occasion || 'day'} bright. We're thrilled to have you.`,
      ],
    });
  }

  try {
    const completion = await openai.chat.completions.create({
      model: 'gpt-4o-mini',
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.9,
    });
    let text = completion.choices[0].message.content.trim();
    text = text.replace(/```json|```/g, '').trim();
    let options = JSON.parse(text);
    if (!Array.isArray(options)) options = [String(options)];
    res.json({ options: options.slice(0, 3) });
  } catch (e) {
    res.status(500).json({ error: 'OpenAI error: ' + e.message });
  }
});

/* ------------------------------ Gifter session --------------------------- */
// Gifter signs in with receiver email + unique code. Returns gifter + receiver info.
app.post('/api/gifter/login', (req, res) => {
  const { email, code } = req.body;
  if (!email || !code) return res.status(400).json({ error: 'Email and code required' });
  const receiver = db.prepare('SELECT * FROM receivers WHERE email = ?').get(email.trim().toLowerCase());
  if (!receiver) return res.status(404).json({ error: 'No receiver with that email' });
  const gifter = db
    .prepare('SELECT * FROM gifters WHERE receiver_uid = ? AND code = ?')
    .get(receiver.uid, code.trim().toUpperCase());
  if (!gifter) return res.status(401).json({ error: 'Invalid code for this receiver' });
  res.json({ gifter, receiver: publicReceiver(receiver) });
});

app.post('/api/gifter/avatar', (req, res) => {
  const { gifterId, avatar } = req.body;
  db.prepare('UPDATE gifters SET avatar = ? WHERE id = ?').run(avatar, gifterId);
  res.json(db.prepare('SELECT * FROM gifters WHERE id = ?').get(gifterId));
});

// Gifter's welcome page data (no password — validated by gifter id + code pair).
app.get('/api/gifter/:gifterId/welcome', (req, res) => {
  const gifter = db.prepare('SELECT * FROM gifters WHERE id = ?').get(req.params.gifterId);
  if (!gifter) return res.status(404).json({ error: 'Gifter not found' });
  const receiver = db.prepare('SELECT * FROM receivers WHERE uid = ?').get(gifter.receiver_uid);
  // Other active gifters — names + avatars only, never what they're buying.
  const others = db
    .prepare('SELECT name, avatar FROM gifters WHERE receiver_uid = ? AND id != ?')
    .all(gifter.receiver_uid, gifter.id);
  res.json({ receiver: publicReceiver(receiver), gifter, others });
});

// Gifter's available gifts — only unclaimed, no claimer info exposed.
app.get('/api/gifter/:gifterId/gifts', (req, res) => {
  const gifter = db.prepare('SELECT * FROM gifters WHERE id = ?').get(req.params.gifterId);
  if (!gifter) return res.status(404).json({ error: 'Gifter not found' });
  const available = db
    .prepare(
      'SELECT id, title, link, image, price, rating FROM gifts WHERE receiver_uid = ? AND claimed_by IS NULL ORDER BY rating DESC, created_at'
    )
    .all(gifter.receiver_uid);
  // What this gifter has already claimed (so they can track progress toward 5).
  const mine = db
    .prepare('SELECT id, title, image, price, rating FROM gifts WHERE claimed_by = ? ORDER BY created_at')
    .all(gifter.id);
  const myTotal = mine.reduce((s, g) => s + g.rating, 0);
  res.json({ available, mine, myTotal, remaining: Math.max(0, 5 - myTotal) });
});

// Gifter claims a gift (enforces the rating-5 rule).
app.post('/api/gifter/:gifterId/claim', (req, res) => {
  const gifter = db.prepare('SELECT * FROM gifters WHERE id = ?').get(req.params.gifterId);
  if (!gifter) return res.status(404).json({ error: 'Gifter not found' });
  const gift = db.prepare('SELECT * FROM gifts WHERE id = ?').get(req.body.giftId);
  if (!gift || gift.receiver_uid !== gifter.receiver_uid)
    return res.status(404).json({ error: 'Gift not found' });
  if (gift.claimed_by) return res.status(409).json({ error: 'Already claimed' });

  const mineTotal = db
    .prepare('SELECT COALESCE(SUM(rating),0) AS t FROM gifts WHERE claimed_by = ?')
    .get(gifter.id).t;
  if (mineTotal >= 5) return res.status(400).json({ error: 'You have already reached a rating of 5' });
  if (mineTotal + gift.rating > 5)
    return res.status(400).json({
      error: `That would exceed 5. You have ${mineTotal}, need exactly ${5 - mineTotal} more.`,
    });

  db.prepare('UPDATE gifts SET claimed_by = ? WHERE id = ?').run(gifter.id, gift.id);
  res.json({ ok: true });
});

function publicReceiver(r) {
  if (!r) return null;
  return {
    display_name: r.display_name,
    occasion: r.occasion,
    age_turning: r.age_turning,
    profile_image: r.profile_image,
    welcome_message: r.welcome_message,
    email: r.email,
  };
}

app.get('/api/health', (_req, res) => res.json({ ok: true }));

app.listen(PORT, () => console.log(`🎁 Server running on http://localhost:${PORT}`));