import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { Avatar } from '../components/Avatars.jsx';

const RULES = [
  'If a gift is shown on the page, it\'s still available. If it\'s gone, another gifter has already claimed it.',
  'Each gift has a rating from 1 to 5. You need to reach a total rating of exactly 5.',
  'A rating-5 gift is bought on its own. Smaller ratings can be combined to reach 5.',
  'You can see who else has joined — but never what they\'re planning to buy. Keep it a surprise!',
];

export default function GifterWelcome() {
  const { gifter, logoutGifter } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!gifter) return;
    api.gifterWelcome(gifter.gifterId).then(setData).catch((e) => setErr(e.message));
  }, [gifter]);

  const logout = () => { logoutGifter(); navigate('/'); };

  if (err) return <div className="center-screen"><div className="card error">{err}</div></div>;
  if (!data) return <div className="center-screen"><div className="serif">Loading…</div></div>;

  const r = data.receiver;
  return (
    <div style={{ minHeight: '100vh', background: 'var(--plum-900)' }}>
      <div style={{ maxWidth: 720, margin: '0 auto', padding: '32px 20px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
          <span className="serif" style={{ color: '#fff', fontSize: '1.4rem', fontWeight: 900 }}>Giftly</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <Avatar id={gifter.avatar || 'fox'} size={36} />
            <button className="btn-ghost" style={{ color: '#fff', borderColor: 'rgba(255,255,255,0.25)', padding: '8px 16px' }} onClick={logout}>
              Leave
            </button>
          </div>
        </div>

        {/* Hero with receiver photo */}
        <div style={{ textAlign: 'center', color: '#fff', marginBottom: 28 }}>
          <div style={{
            width: 140, height: 140, borderRadius: '50%', margin: '0 auto 18px',
            background: r.profile_image ? `url(${r.profile_image}) center/cover` : 'var(--coral)',
            border: '4px solid var(--gold)', display: 'grid', placeItems: 'center', fontSize: 50,
          }}>{!r.profile_image && '🎉'}</div>
          <h1 style={{ fontSize: '2.6rem' }}>
            {r.display_name || 'Our host'}'s {(r.occasion || 'celebration').toLowerCase()}
          </h1>
          {r.age_turning ? <p style={{ opacity: 0.8, fontSize: '1.1rem' }}>Turning {r.age_turning} 🎂</p> : null}
        </div>

        {/* AI welcome message */}
        {r.welcome_message && (
          <div className="card" style={{ marginBottom: 20, textAlign: 'center', fontSize: '1.1rem', lineHeight: 1.6 }}>
            {r.welcome_message}
          </div>
        )}

        {/* Rules */}
        <div className="card" style={{ marginBottom: 20 }}>
          <h3 style={{ fontSize: '1.3rem', marginBottom: 14 }}>House rules 📋</h3>
          <ol style={{ margin: 0, paddingLeft: 20, display: 'grid', gap: 10 }}>
            {RULES.map((rule, i) => <li key={i} style={{ lineHeight: 1.5 }}>{rule}</li>)}
          </ol>
        </div>

        {/* Other gifters — names + avatars only */}
        <div className="card" style={{ marginBottom: 24 }}>
          <h3 style={{ fontSize: '1.3rem', marginBottom: 6 }}>Who else is here</h3>
          <p className="muted" style={{ marginTop: 0, fontSize: '0.9rem' }}>
            You can see who's joined, but their picks stay secret.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, marginTop: 12 }}>
            {data.others.length === 0 && <span className="muted">You're the first one here!</span>}
            {data.others.map((o, i) => (
              <div key={i} style={{ textAlign: 'center', width: 64 }}>
                <Avatar id={o.avatar || 'fox'} size={48} />
                <div style={{ fontSize: '0.78rem', marginTop: 4 }}>{o.name}</div>
              </div>
            ))}
          </div>
        </div>

        <button className="btn-primary" style={{ width: '100%', fontSize: '1.1rem', padding: 16 }}
          onClick={() => navigate('/g/gifts')}>
          See available gifts →
        </button>
      </div>
    </div>
  );
}
