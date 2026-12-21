import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api.js';
import { Stars } from '../components/Stars.jsx';
import { Avatar } from '../components/Avatars.jsx';

const RULES = [
  'If a gift is shown on the page, it\'s still available. If it\'s gone, another gifter has already claimed it.',
  'Each gift has a rating from 1 to 5. You need to reach a total rating of exactly 5.',
  'A rating-5 gift is bought on its own. Smaller ratings can be combined to reach 5.',
  'You can see who else has joined — but never what they\'re planning to buy. Keep it a surprise!',
];

// Shows the receiver exactly what a gifter sees — same welcome hero, same
// rules, same available-gifts grid in the same most-wanted-first order —
// without needing a separate gifter login. Read-only: claim buttons are
// disabled here, since the receiver isn't actually a gifter.
export default function ReceiverPreview() {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    api.previewAsGifter().then(setData).catch((e) => setErr(e.message));
  }, []);

  if (err) return <div className="card error">{err}</div>;
  if (!data) return <div className="center-screen"><div className="serif">Loading…</div></div>;

  const r = data.receiver;

  return (
    <div>
      <span className="pill pill-plum">Hidden from gifters</span>

      {/* Unmissable banner so it's never confused with the real gifter view */}
      <div className="card" style={{
        marginTop: 14, marginBottom: 24, background: 'var(--gold)', border: 'none',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ fontSize: 22 }}>👁️</span>
          <strong style={{ color: 'var(--plum-900)' }}>
            Preview mode — this is exactly what your gifters see. Nothing here is clickable.
          </strong>
        </div>
        <button className="btn-ghost" onClick={() => navigate('/app/gifts')}>← Back to My Gifts</button>
      </div>

      {/* --- Below this line mirrors the real gifter welcome + gifts pages --- */}
      <div style={{ background: 'var(--plum-900)', borderRadius: 'var(--radius)', overflow: 'hidden' }}>
        <div style={{ maxWidth: 720, margin: '0 auto', padding: '32px 20px' }}>
          <div style={{ textAlign: 'center', color: '#fff', marginBottom: 28 }}>
            <div style={{
              width: 120, height: 120, borderRadius: '50%', margin: '0 auto 16px',
              background: r.profile_image ? `url(${r.profile_image}) center/cover` : 'var(--coral)',
              border: '4px solid var(--gold)', display: 'grid', placeItems: 'center', fontSize: 44,
            }}>{!r.profile_image && '🎉'}</div>
            <h2 style={{ fontSize: '2rem' }}>
              {r.display_name || 'Our host'}'s {(r.occasion || 'celebration').toLowerCase()}
            </h2>
            {r.age_turning ? <p style={{ opacity: 0.8 }}>Turning {r.age_turning} 🎂</p> : null}
          </div>

          {r.welcome_message && (
            <div className="card" style={{ marginBottom: 18, textAlign: 'center', lineHeight: 1.6 }}>
              {r.welcome_message}
            </div>
          )}

          <div className="card" style={{ marginBottom: 18 }}>
            <h3 style={{ fontSize: '1.15rem', marginBottom: 12 }}>House rules 📋</h3>
            <ol style={{ margin: 0, paddingLeft: 20, display: 'grid', gap: 8 }}>
              {RULES.map((rule, i) => <li key={i} style={{ lineHeight: 1.5 }}>{rule}</li>)}
            </ol>
          </div>

          <div className="card" style={{ marginBottom: 4 }}>
            <h3 style={{ fontSize: '1.15rem', marginBottom: 6 }}>Who else is here</h3>
            <p className="muted" style={{ marginTop: 0, fontSize: '0.88rem' }}>
              Gifters can see who's joined, but never what they're planning to buy.
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, marginTop: 10 }}>
              {data.others.length === 0 && <span className="muted">Nobody's joined yet.</span>}
              {data.others.map((o, i) => (
                <div key={i} style={{ textAlign: 'center', width: 60 }}>
                  <Avatar id={o.avatar || 'fox'} size={44} />
                  <div style={{ fontSize: '0.75rem', marginTop: 4, color: '#fff' }}>{o.name}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <h3 style={{ fontSize: '1.4rem', margin: '28px 0 4px', color: 'var(--plum-900)' }}>Available gifts</h3>
      <p className="muted" style={{ marginTop: 0, fontSize: '0.9rem' }}>
        🎁 Listed in the order they're most wanted — starting with the top pick.
      </p>

      {data.available.length === 0 ? (
        <div className="card muted" style={{ textAlign: 'center', padding: 40 }}>
          Nothing available right now — everything's either claimed or your list is empty.
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 20, marginTop: 16 }}>
          {data.available.map((g) => (
            <div key={g.id} className="card" style={{ padding: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
              <div style={{
                height: 180,
                background: g.image ? `url(${g.image}) center/cover` : 'var(--plum-100)',
                display: 'grid', placeItems: 'center', fontSize: 40,
              }}>
                {!g.image && '🎁'}
              </div>
              <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 8, flex: 1 }}>
                <strong style={{ fontSize: '1.05rem' }}>{g.title}</strong>
                <Stars value={g.rating} size={16} />
                <div className="muted" style={{ fontSize: '0.9rem' }}>
                  {g.price ? `R${g.price}` : 'No price'}
                </div>
                <div style={{ flex: 1 }} />
                <button className="btn-ghost" disabled style={{ width: '100%', opacity: 0.6, cursor: 'not-allowed' }}>
                  Preview only · {g.rating}★
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}