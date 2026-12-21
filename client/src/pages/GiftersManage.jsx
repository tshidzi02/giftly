import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { Avatar } from '../components/Avatars.jsx';

// The live site every gifter needs to visit. Update this if you ever move
// to a custom domain instead of the default giftly-ae2bc.web.app one.
const SITE_URL = 'https://giftly-ae2bc.web.app';

// Builds the full welcome message for a specific gifter, with the real site
// link and their real code already filled in — nothing left to edit by hand.
function buildWelcomeMessage(gifter) {
  return `Hi! I'm so excited to have you join in on the celebration 🎉 I've set up a gift registry using Giftly so it's easy for everyone to find something I'd genuinely love, without worrying about duplicates or guessing sizes and preferences.

Here's how it works: every gift on my list has a rating from 1 to 5, and the idea is simple — pick any combination of gifts that adds up to exactly 5. That could be one big rating-5 gift all on its own, or a few smaller ones together. Once you've claimed enough to reach 5, you're all set, and everyone else can see it's taken care of so there's no overlap.

To get started, just head to the website below and enter your unique code — that's what lets you see the list and claim what you'd like:

Website: ${SITE_URL}
Your code: ${gifter.code}

Once you're in, you'll see everything available with photos, prices, and links so you know exactly what you're getting — no guessing, no awkward duplicate gifts. It only takes a couple of minutes to browse and claim something. Thank you so much for being part of this — it genuinely means the world to me, and I can't wait to celebrate with you soon! 💕
💛 I built Giftly myself, with a lot of time, care, and love — I hope using it for this celebration feels just as special. If you enjoyed it, you're welcome to make one of your own too, for your own birthday or any other occasion worth celebrating.`;
}

export default function GiftersManage() {
  const { receiver } = useAuth();
  const [gifters, setGifters] = useState([]);
  const [name, setName] = useState('');
  const [err, setErr] = useState('');
  const [copied, setCopied] = useState(null);

  const load = () => api.listGifters().then(setGifters).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);

  const add = async (e) => {
    e.preventDefault();
    setErr('');
    try { await api.addGifter(name); setName(''); load(); }
    catch (e) { setErr(e.message); }
  };
  const remove = async (id) => { await api.removeGifter(id); load(); };

  const copyInvite = (g) => {
    navigator.clipboard.writeText(buildWelcomeMessage(g));
    setCopied(g.id);
    setTimeout(() => setCopied(null), 1500);
  };

  return (
    <div style={{ maxWidth: 760 }}>
      <span className="pill pill-plum">Hidden from gifters</span>
      <h1 style={{ fontSize: '2.4rem', color: 'var(--plum-900)', margin: '12px 0 6px' }}>Gifters & Codes</h1>
      <p className="muted">
        Add a gifter and we'll generate a unique code. They sign in with your email
        (<strong>{receiver?.email}</strong>) plus their code.
      </p>

      <form className="card" onSubmit={add} style={{ display: 'flex', gap: 12, alignItems: 'flex-end', marginTop: 20 }}>
        <div className="field" style={{ flex: 1, margin: 0 }}>
          <label>Gifter's name</label>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Aunt Lerato" required />
        </div>
        <button className="btn-primary">Generate code</button>
      </form>
      {err && <div className="error">{err}</div>}

      <div style={{ display: 'grid', gap: 12, marginTop: 20 }}>
        {gifters.length === 0 && <div className="card muted">No gifters yet.</div>}
        {gifters.map((g) => (
          <div key={g.id} className="card" style={{ display: 'flex', alignItems: 'center', gap: 14, padding: 16 }}>
            <Avatar id={g.avatar || 'fox'} />
            <div style={{ flex: 1 }}>
              <strong>{g.name}</strong>
              <div className="muted" style={{ fontSize: '0.85rem' }}>
                {g.avatar ? 'Joined' : 'Not signed in yet'}
              </div>
            </div>
            <code style={{
              background: 'var(--plum-100)', color: 'var(--plum-700)', padding: '8px 14px',
              borderRadius: 10, fontWeight: 700, letterSpacing: 3, fontSize: '1.05rem',
            }}>{g.code}</code>
            <button className="btn-ghost" style={{ padding: '9px 14px' }} onClick={() => copyInvite(g)}>
              {copied === g.id ? 'Copied!' : 'Copy welcome message'}
            </button>
            <button className="btn-ghost" style={{ padding: '9px 14px' }} onClick={() => remove(g.id)}>Remove</button>
          </div>
        ))}
      </div>
    </div>
  );
}