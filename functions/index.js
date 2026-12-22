import express from 'express';
import cors from 'cors';
import { onRequest } from 'firebase-functions/v2/https';
import { setGlobalOptions } from 'firebase-functions/v2';
import admin from 'firebase-admin';
import { customAlphabet } from 'nanoid';
import OpenAI from 'openai';
import { scrapeLink } from './scrape.js';
import { importWishlist } from './wishlist.js';
import { productsFromHtml, productsFromJson, reconcile } from './importers.js';


admin.initializeApp();
const db = admin.firestore();
const FieldValue = admin.firestore.FieldValue;

setGlobalOptions({ region: 'us-central1', maxInstances: 10 });

const app = express();
// Hosting rewrites keep this same-origin from the browser's point of view,
// so an open CORS policy here is safe — every receiver route is still
// gated by requireReceiver, and the gifter routes are meant to be public.
app.use(cors({ origin: true }));
app.use(express.json({ limit: '8mb' }));

const code6 = customAlphabet('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 6);

const openai = process.env.OPENAI_API_KEY
  ? new OpenAI({ apiKey: process.env.OPENAI_API_KEY })
  : null;

/* ----------------------------- auth middleware ---------------------------- */
async function requireReceiver(req, res, next) {
  try {
    const auth = req.headers.authorization || '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
    if (!token) return res.status(401).json({ error: 'Missing token' });
    const decoded = await admin.auth().verifyIdToken(token);
    req.uid = decoded.uid;
    req.email = decoded.email;
    req.tokenName = decoded.name;
    req.tokenPicture = decoded.picture;
    next();
  } catch (e) {
    res.status(401).json({ error: 'Invalid token: ' + e.message });
  }
}

/* ------------------------------ collections -------------------------------- */
const receiversCol = () => db.collection('receivers');
const giftersCol = () => db.collection('gifters');
const giftsCol = () => db.collection('gifts');

function docWithId(doc) {
  return { id: doc.id, ...doc.data() };
}

/* ------------------------------ Receiver API ----------------------------- */
app.post('/api/receiver/bootstrap', requireReceiver, async (req, res) => {
  const ref = receiversCol().doc(req.uid);
  const snap = await ref.get();
  if (!snap.exists) {
    await ref.set({
      uid: req.uid,
      email: req.email || '',
      display_name: req.tokenName || '',
      profile_image: req.tokenPicture || '',
      dob: null,
      age_turning: null,
      occasion: null,
      welcome_message: null,
      created_at: FieldValue.serverTimestamp(),
    });
  }
  const fresh = await ref.get();
  res.json(docWithId(fresh));
});

app.get('/api/receiver/me', requireReceiver, async (req, res) => {
  const snap = await receiversCol().doc(req.uid).get();
  res.json(snap.exists ? docWithId(snap) : null);
});

app.put('/api/receiver/me', requireReceiver, async (req, res) => {
  const { display_name, dob, age_turning, occasion, profile_image, welcome_message } = req.body;

  const safeWelcome =
    welcome_message == null
      ? null
      : typeof welcome_message === 'string'
        ? welcome_message
        : JSON.stringify(welcome_message);

  const updates = {};
  if (display_name != null) updates.display_name = display_name;
  if (dob != null) updates.dob = dob;
  if (age_turning != null) updates.age_turning = age_turning;
  if (occasion != null) updates.occasion = occasion;
  if (profile_image != null) updates.profile_image = profile_image;
  if (safeWelcome != null) updates.welcome_message = safeWelcome;

  const ref = receiversCol().doc(req.uid);
  await ref.set(updates, { merge: true });
  const fresh = await ref.get();
  res.json(docWithId(fresh));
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

/* ------------------------------- Gifters API ------------------------------ */
app.get('/api/gifters', requireReceiver, async (req, res) => {
  const snap = await giftersCol().where('receiver_uid', '==', req.uid).orderBy('created_at').get();
  res.json(snap.docs.map(docWithId));
});

app.post('/api/gifters', requireReceiver, async (req, res) => {
  const { name } = req.body;
  if (!name || !name.trim()) return res.status(400).json({ error: 'Name required' });

  let code;
  let exists = true;
  while (exists) {
    code = code6();
    const check = await giftersCol().where('code', '==', code).limit(1).get();
    exists = !check.empty;
  }

  const ref = await giftersCol().add({
    receiver_uid: req.uid,
    name: name.trim(),
    code,
    avatar: '',
    created_at: FieldValue.serverTimestamp(),
  });
  const snap = await ref.get();
  res.json(docWithId(snap));
});

app.delete('/api/gifters/:id', requireReceiver, async (req, res) => {
  const gifterId = req.params.id;
  // Un-claim any gifts this gifter had.
  const claimed = await giftsCol()
    .where('receiver_uid', '==', req.uid)
    .where('claimed_by', '==', gifterId)
    .get();
  const batch = db.batch();
  claimed.docs.forEach((d) => batch.update(d.ref, { claimed_by: null }));
  await batch.commit();

  const ref = giftersCol().doc(gifterId);
  const snap = await ref.get();
  if (snap.exists && snap.data().receiver_uid === req.uid) await ref.delete();
  res.json({ ok: true });
});

/* -------------------------------- Gifts API ------------------------------ */
// Sorted by `priority` — the receiver's own "most wanted to least wanted"
// ranking, set via drag-free up/down reordering on the My Gifts page. This
// is deliberately sorted in JS rather than via Firestore's orderBy():
// orderBy() silently EXCLUDES documents missing the sorted field, and gifts
// added before this ranking feature existed have no `priority` yet — an
// orderBy('priority') query would have made them vanish from the list
// entirely instead of just sorting to the bottom.
app.get('/api/gifts', requireReceiver, async (req, res) => {
  const [giftsSnap, giftersSnap] = await Promise.all([
    giftsCol().where('receiver_uid', '==', req.uid).get(),
    giftersCol().where('receiver_uid', '==', req.uid).get(),
  ]);
  const gifterNames = new Map(giftersSnap.docs.map((d) => [d.id, d.data().name]));

  const rows = giftsSnap.docs.map((d) => {
    const g = docWithId(d);
    return { ...g, claimed_by_name: g.claimed_by ? gifterNames.get(g.claimed_by) || null : null };
  });

  rows.sort((a, b) => {
    const pa = a.priority ?? Infinity; // no priority yet → sorts after every ranked gift
    const pb = b.priority ?? Infinity;
    if (pa !== pb) return pa - pb;
    const ta = a.created_at?.toMillis ? a.created_at.toMillis() : 0;
    const tb = b.created_at?.toMillis ? b.created_at.toMillis() : 0;
    return ta - tb; // tie-break: oldest first, same as the old default order
  });

  res.json(rows);
});

app.post('/api/gifts', requireReceiver, async (req, res) => {
  const { title, link, image, price, rating } = req.body;
  if (!title || !rating) return res.status(400).json({ error: 'Title and rating required' });
  const r = Math.max(1, Math.min(5, parseInt(rating, 10)));

  // New gifts land at the bottom of the "most wanted" ranking by default —
  // the receiver can move them up afterward if they actually want it a lot.
  const countSnap = await giftsCol().where('receiver_uid', '==', req.uid).count().get();
  const priority = countSnap.data().count;

  const ref = await giftsCol().add({
    receiver_uid: req.uid,
    title,
    link: link || '',
    image: image || '',
    price: price || 0,
    rating: r,
    priority,
    claimed_by: null,
    created_at: FieldValue.serverTimestamp(),
  });
  const snap = await ref.get();
  res.json(docWithId(snap));
});

app.put('/api/gifts/:id', requireReceiver, async (req, res) => {
  const ref = giftsCol().doc(req.params.id);
  const snap = await ref.get();
  if (!snap.exists || snap.data().receiver_uid !== req.uid)
    return res.status(404).json({ error: 'Gift not found' });

  const { title, link, image, price, rating } = req.body;
  if (!title || !rating) return res.status(400).json({ error: 'Title and rating required' });
  const r = Math.max(1, Math.min(5, parseInt(rating, 10)));

  await ref.update({
    title,
    link: link || '',
    image: image || '',
    price: price || 0,
    rating: r,
  });
  const updated = await ref.get();
  res.json(docWithId(updated));
});

// Persist a full new "most wanted to least wanted" order for the receiver's
// gifts. The client sends the complete ordered list of gift ids every time
// (simpler and more robust than sending individual swap operations), and
// this writes `priority: <position in that list>` for each one.
app.put('/api/gifts/reorder', requireReceiver, async (req, res) => {
  const { ids } = req.body;
  if (!Array.isArray(ids) || !ids.length)
    return res.status(400).json({ error: 'ids array required' });

  // Never trust ids from the client blindly — only touch gifts that
  // actually belong to this receiver, in case a stray/crafted id shows up.
  const ownedSnap = await giftsCol().where('receiver_uid', '==', req.uid).get();
  const owned = new Set(ownedSnap.docs.map((d) => d.id));

  const batch = db.batch();
  let position = 0;
  for (const id of ids) {
    if (!owned.has(id)) continue;
    batch.update(giftsCol().doc(id), { priority: position });
    position++;
  }
  await batch.commit();
  res.json({ ok: true, reordered: position });
});

app.delete('/api/gifts/:id', requireReceiver, async (req, res) => {
  const ref = giftsCol().doc(req.params.id);
  const snap = await ref.get();
  if (snap.exists && snap.data().receiver_uid === req.uid) await ref.delete();
  res.json({ ok: true });
});

/* --------------------------- Wishlist import ----------------------------- */
app.post('/api/gifts/import', requireReceiver, async (req, res) => {
  const { link } = req.body;
  if (!link) return res.status(400).json({ error: 'Wishlist link required' });

  try {
    const existingSnap = await giftsCol().where('receiver_uid', '==', req.uid).get();
    const existing = existingSnap.docs.map(docWithId);

    const result = await importWishlist(link, existing);

    const batch = db.batch();
    for (const g of result.removed) batch.delete(giftsCol().doc(g.id));
    await batch.commit();

    res.json(result);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.post('/api/gifts/bulk', requireReceiver, async (req, res) => {
  const { gifts } = req.body;
  if (!Array.isArray(gifts) || !gifts.length)
    return res.status(400).json({ error: 'No gifts to add' });

  const existingSnap = await giftsCol().where('receiver_uid', '==', req.uid).get();
  const existingPlids = new Set(
    existingSnap.docs
      .map((d) => (String(d.data().link || '').match(/PLID(\d+)/i) || [])[1])
      .filter(Boolean)
  );
  // Imported gifts land after everything already ranked, in the order they arrive.
  let nextPriority = existingSnap.size;

  const batch = db.batch();
  let added = 0;
  let skipped = 0;
  for (const g of gifts) {
    if (!g.title || !g.rating) continue;
    const plid = (String(g.link || '').match(/PLID(\d+)/i) || [])[1];
    if (plid && existingPlids.has(plid)) { skipped++; continue; }
    if (plid) existingPlids.add(plid);

    const rating = Math.max(1, Math.min(5, parseInt(g.rating, 10)));
    const ref = giftsCol().doc();
    batch.set(ref, {
      receiver_uid: req.uid,
      title: g.title,
      link: g.link || '',
      image: g.image || '',
      price: Number(g.price) || 0,
      rating,
      priority: nextPriority++,
      claimed_by: null,
      created_at: FieldValue.serverTimestamp(),
    });
    added++;
  }
  await batch.commit();
  res.json({ added, skipped });
});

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

    const existingSnap = await giftsCol().where('receiver_uid', '==', req.uid).get();
    const existing = existingSnap.docs.map(docWithId);

    const result = reconcile(found, existing);

    const batch = db.batch();
    for (const g of result.removed) batch.delete(giftsCol().doc(g.id));
    await batch.commit();

    res.json(result);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

/* --------------------------- AI welcome generator ------------------------ */
app.post('/api/welcome/generate', requireReceiver, async (req, res) => {
  const snap = await receiversCol().doc(req.uid).get();
  if (!snap.exists) return res.status(404).json({ error: 'Receiver not found' });
  const me = snap.data();

  const prompt = `You are writing warm welcome messages for a gift registry.
Receiver name: ${me.display_name || 'the host'}
Occasion: ${me.occasion || 'birthday'}
Age turning: ${me.age_turning || 'n/a'}
Write 3 distinct short welcome messages (2-4 sentences each) that thank gifters for joining,
welcome them warmly, and mention it's for the ${me.occasion || 'celebration'}.
Return ONLY a JSON array of 3 strings, no extra text.`;

  if (!openai) {
    const n = me.display_name || 'our host';
    return res.json({
      options: [
        `Welcome, and thank you for joining ${n}'s gift registry! Your presence means the world. Let's make this ${me.occasion || 'celebration'} unforgettable.`,
        `So glad you're here! ${n} is turning ${me.age_turning || 'another wonderful year'} and your kindness helps make it special. Thanks for being part of it.`,
        `Thank you for joining the celebration! Pick a gift below and help make ${n}'s ${me.occasion || 'day'} bright. We're thrilled to have you.`,
      ],
    });
  }

  // AI SAVER: at most 3 AI generations per host per day; after that the
  // free built-in messages are shown. Answers are short (max 300 tokens).
  const today = new Date().toISOString().slice(0, 10);
  const used = me.welcome_ai_day === today ? Number(me.welcome_ai_count || 0) : 0;
  if (used >= 3) {
    const n = me.display_name || 'our host';
    return res.json({
      limited: true,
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
      max_tokens: 300,
    });
    await receiversCol().doc(req.uid).set({ welcome_ai_day: today, welcome_ai_count: used + 1 }, { merge: true });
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
app.post('/api/gifter/login', async (req, res) => {
  const { email, code } = req.body;
  if (!email || !code) return res.status(400).json({ error: 'Email and code required' });

  const receiverSnap = await receiversCol().where('email', '==', email.trim().toLowerCase()).limit(1).get();
  if (receiverSnap.empty) return res.status(404).json({ error: 'No receiver with that email' });
  const receiver = docWithId(receiverSnap.docs[0]);

  const gifterSnap = await giftersCol()
    .where('receiver_uid', '==', receiver.uid)
    .where('code', '==', code.trim().toUpperCase())
    .limit(1)
    .get();
  if (gifterSnap.empty) return res.status(401).json({ error: 'Invalid code for this receiver' });

  res.json({ gifter: docWithId(gifterSnap.docs[0]), receiver: publicReceiver(receiver) });
});

app.post('/api/gifter/avatar', async (req, res) => {
  const { gifterId, avatar } = req.body;
  const ref = giftersCol().doc(gifterId);
  await ref.set({ avatar }, { merge: true });
  const snap = await ref.get();
  res.json(docWithId(snap));
});

app.get('/api/gifter/:gifterId/welcome', async (req, res) => {
  const gifterSnap = await giftersCol().doc(req.params.gifterId).get();
  if (!gifterSnap.exists) return res.status(404).json({ error: 'Gifter not found' });
  const gifter = docWithId(gifterSnap);

  const receiverSnap = await receiversCol().doc(gifter.receiver_uid).get();
  const receiver = receiverSnap.exists ? docWithId(receiverSnap) : null;

  const othersSnap = await giftersCol().where('receiver_uid', '==', gifter.receiver_uid).get();
  const others = othersSnap.docs
    .filter((d) => d.id !== gifter.id)
    .map((d) => ({ name: d.data().name, avatar: d.data().avatar }));

  res.json({ receiver: publicReceiver(receiver), gifter, others });
});

app.get('/api/gifter/:gifterId/gifts', async (req, res) => {
  const gifterSnap = await giftersCol().doc(req.params.gifterId).get();
  if (!gifterSnap.exists) return res.status(404).json({ error: 'Gifter not found' });
  const gifter = docWithId(gifterSnap);

  const availableSnap = await giftsCol()
    .where('receiver_uid', '==', gifter.receiver_uid)
    .where('claimed_by', '==', null)
    .get();
  // Same ordering the receiver set on My Gifts (most wanted first) — not
  // sorted by rating, since rating is just the gifter point-system value,
  // not a preference order.
  const available = availableSnap.docs.map(docWithId).sort((a, b) => {
    const pa = a.priority ?? Infinity;
    const pb = b.priority ?? Infinity;
    if (pa !== pb) return pa - pb;
    const ta = a.created_at?.toMillis ? a.created_at.toMillis() : 0;
    const tb = b.created_at?.toMillis ? b.created_at.toMillis() : 0;
    return ta - tb;
  });

  const mineSnap = await giftsCol().where('claimed_by', '==', gifter.id).get();
  const mine = mineSnap.docs.map(docWithId);
  const myTotal = mine.reduce((s, g) => s + g.rating, 0);

  res.json({ available, mine, myTotal, remaining: Math.max(0, 5 - myTotal) });
});

app.post('/api/gifter/:gifterId/claim', async (req, res) => {
  const gifterId = req.params.gifterId;
  const giftId = req.body.giftId;

  const gifterSnap = await giftersCol().doc(gifterId).get();
  if (!gifterSnap.exists) return res.status(404).json({ error: 'Gifter not found' });
  const gifter = docWithId(gifterSnap);

  try {
    await db.runTransaction(async (tx) => {
      const giftRef = giftsCol().doc(giftId);
      const giftSnap = await tx.get(giftRef);
      if (!giftSnap.exists || giftSnap.data().receiver_uid !== gifter.receiver_uid) {
        throw Object.assign(new Error('Gift not found'), { status: 404 });
      }
      const gift = giftSnap.data();
      if (gift.claimed_by) throw Object.assign(new Error('Already claimed'), { status: 409 });

      const mineSnap = await tx.get(giftsCol().where('claimed_by', '==', gifterId));
      const mineTotal = mineSnap.docs.reduce((s, d) => s + d.data().rating, 0);

      if (mineTotal >= 5) throw Object.assign(new Error('You have already reached a rating of 5'), { status: 400 });
      if (mineTotal + gift.rating > 5) {
        throw Object.assign(
          new Error(`That would exceed 5. You have ${mineTotal}, need exactly ${5 - mineTotal} more.`),
          { status: 400 }
        );
      }

      tx.update(giftRef, { claimed_by: gifterId });
    });
    res.json({ ok: true });
  } catch (e) {
    res.status(e.status || 500).json({ error: e.message });
  }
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

/* --------------------------- Receiver: preview as gifter ------------------ */
// Lets the receiver see exactly what a gifter sees — same data shape as the
// public gifter routes, but scoped by the receiver's own Firebase auth
// instead of a gifter code, and read-only (no claim action here).
app.get('/api/receiver/preview', requireReceiver, async (req, res) => {
  const receiverSnap = await receiversCol().doc(req.uid).get();
  if (!receiverSnap.exists) return res.status(404).json({ error: 'Receiver not found' });
  const receiver = docWithId(receiverSnap);

  const [othersSnap, availableSnap] = await Promise.all([
    giftersCol().where('receiver_uid', '==', req.uid).get(),
    giftsCol().where('receiver_uid', '==', req.uid).where('claimed_by', '==', null).get(),
  ]);

  const others = othersSnap.docs.map((d) => ({ name: d.data().name, avatar: d.data().avatar }));

  // Same most-wanted-first ordering gifters actually see.
  const available = availableSnap.docs.map(docWithId).sort((a, b) => {
    const pa = a.priority ?? Infinity;
    const pb = b.priority ?? Infinity;
    if (pa !== pb) return pa - pb;
    const ta = a.created_at?.toMillis ? a.created_at.toMillis() : 0;
    const tb = b.created_at?.toMillis ? b.created_at.toMillis() : 0;
    return ta - tb;
  });

  res.json({ receiver: publicReceiver(receiver), others, available });
});

app.get('/api/health', (_req, res) => res.json({ ok: true }));

/* --------------------------- Recruiter demo ------------------------------ */
// /demo?code=... on the website calls this. If the code matches the one in
// Firestore (_config/recruiter, written by your installer), the demo host's
// registry is reset to a sample birthday and a sign-in token is returned.
const DEMO_UID = 'recruiter-demo';
const DEMO_EMAIL = 'recruiter-demo@giftly.app';
const DEMO_GIFTER_CODE = 'DMQ7XZ';
const demoHits = new Map();
const normCode = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

app.post('/api/demo-login', async (req, res) => {
  try {
    const ip = req.headers['x-forwarded-for'] || req.ip || 'x';
    const now = Date.now();
    const hits = (demoHits.get(ip) || []).filter((t) => now - t < 10 * 60_000);
    hits.push(now);
    demoHits.set(ip, hits);
    if (hits.length > 10) return res.status(429).json({ error: 'Too many tries. Wait a few minutes.' });

    const cfg = await db.collection('_config').doc('recruiter').get();
    const expected = cfg.exists ? normCode(cfg.data().code) : '';
    if (!expected || normCode(req.body?.code) !== expected) return res.status(401).json({ error: 'This demo link has expired.' });

    try { await admin.auth().getUser(DEMO_UID); }
    catch { await admin.auth().createUser({ uid: DEMO_UID, email: DEMO_EMAIL, emailVerified: true, displayName: 'Thandi (demo)' }); }

    // wipe the old demo registry
    const [oldGifts, oldGifters] = await Promise.all([
      giftsCol().where('receiver_uid', '==', DEMO_UID).get(),
      giftersCol().where('receiver_uid', '==', DEMO_UID).get(),
    ]);
    const wipe = db.batch();
    oldGifts.docs.forEach((d) => wipe.delete(d.ref));
    oldGifters.docs.forEach((d) => wipe.delete(d.ref));
    await wipe.commit();

    // fresh sample registry
    const batch = db.batch();
    batch.set(receiversCol().doc(DEMO_UID), {
      uid: DEMO_UID, email: DEMO_EMAIL, display_name: 'Thandi', profile_image: '',
      dob: '2002-02-14', age_turning: 25, occasion: 'birthday',
      welcome_message: "Thank you for celebrating my 25th with me! Pick anything you like below - every gift is a little star, and together we'll make it a day to remember.",
      created_at: FieldValue.serverTimestamp(),
    });
    const gifters = [
      { name: 'Lerato', code: DEMO_GIFTER_CODE },
      { name: 'Sipho', code: 'DMQ7XY' },
      { name: 'Aunt Grace', code: 'DMQ7XW' },
    ].map((g) => ({ ref: giftersCol().doc(), ...g }));
    gifters.forEach((g) => batch.set(g.ref, {
      receiver_uid: DEMO_UID, name: g.name, code: g.code, avatar: '', created_at: FieldValue.serverTimestamp(),
    }));
    const gifts = [
      ['Wireless noise-cancelling headphones', 1899, 5],
      ['Le Creuset-style cast iron pot', 1299, 4],
      ['Kindle e-reader', 2199, 5],
      ['Scented candle gift set', 349, 1],
      ['Instax mini instant camera', 1499, 3],
      ['Personalised leather journal', 289, 1],
      ['Spa voucher for two', 950, 2],
      ['Indoor plant with ceramic pot', 420, 2],
    ];
    gifts.forEach(([title, price, rating], i) => batch.set(giftsCol().doc(), {
      receiver_uid: DEMO_UID, title, link: '', image: '', price, rating, priority: i,
      claimed_by: i === 3 ? gifters[1].ref.id : null, created_at: FieldValue.serverTimestamp(),
    }));
    await batch.commit();

    const token = await admin.auth().createCustomToken(DEMO_UID, { demo: true });
    res.json({ token, gifterEmail: DEMO_EMAIL, gifterCode: DEMO_GIFTER_CODE });
  } catch (e) {
    console.error('demo-login failed', e);
    res.status(500).json({ error: 'The demo could not start. Please try again in a minute.' });
  }
});

export const api = onRequest(app);