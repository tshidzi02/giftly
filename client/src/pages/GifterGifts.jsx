import { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { Stars } from '../components/Stars.jsx';

export default function GifterGifts() {
  const { gifter } = useAuth();
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(() => {
    if (!gifter) return;
    api.gifterGifts(gifter.gifterId).then(setData).catch((e) => setErr(e.message));
  }, [gifter]);
  useEffect(() => { load(); }, [load]);

  const claim = async (giftId) => {
    setErr(''); setBusyId(giftId);
    try { await api.gifterClaim(gifter.gifterId, giftId); load(); }
    catch (e) { setErr(e.message); } finally { setBusyId(null); }
  };

  if (!data) return <div className="center-screen"><div className="serif">Loading…</div></div>;

  const done = data.remaining === 0;

  return (
    <div className="container" style={{ padding: '32px 24px 60px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, flexWrap: 'wrap', gap: 12 }}>
        <h1 style={{ fontSize: '2.4rem', color: 'var(--plum-900)' }}>Available gifts</h1>
        <Link to="/g"><button className="btn-ghost">← Welcome page</button></Link>
      </div>

      {/* Tells gifters WHY the list is ordered the way it is, so it doesn't
          look random — the server already sorts `available` by the
          receiver's own most-wanted-first ranking (see functions/index.js). */}
      {!done && data.available.length > 0 && (
        <p className="muted" style={{ fontSize: '0.9rem', margin: '0 0 16px' }}>
          🎁 These gifts are listed in the order they're most wanted — starting with the top pick.
        </p>
      )}

      {/* Progress toward rating 5 */}
      <div className="card" style={{ marginBottom: 24, display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'wrap' }}>
        <div>
          <div className="muted" style={{ fontSize: '0.85rem', fontWeight: 600 }}>Your rating progress</div>
          <div className="serif" style={{ fontSize: '2.2rem', fontWeight: 900, color: done ? 'var(--ok)' : 'var(--coral)' }}>
            {data.myTotal} / 5
          </div>
        </div>
        <div style={{ flex: 1, minWidth: 200 }}>
          <div style={{ height: 12, background: 'var(--plum-100)', borderRadius: 999, overflow: 'hidden' }}>
            <div style={{ width: `${(data.myTotal / 5) * 100}%`, height: '100%', background: done ? 'var(--ok)' : 'var(--coral)', transition: 'width .3s' }} />
          </div>
          <p className="muted" style={{ fontSize: '0.88rem', marginTop: 8, marginBottom: 0 }}>
            {done ? '🎉 You\'ve reached 5 — you\'re all done!' : `${data.remaining} more rating point${data.remaining === 1 ? '' : 's'} to go.`}
          </p>
        </div>
      </div>

      {/* What this gifter already claimed */}
      {data.mine.length > 0 && (
        <div className="card" style={{ marginBottom: 24, background: '#fff' }}>
          <h3 style={{ fontSize: '1.1rem', marginBottom: 10 }}>Your picks</h3>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            {data.mine.map((g) => (
              <div key={g.id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span className="pill pill-gold">{g.title} · {g.rating}★</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {err && <div className="card error" style={{ marginBottom: 16 }}>{err}</div>}

      {/* Available grid */}
      {done ? (
        <div className="card" style={{ textAlign: 'center', padding: 40 }}>
          <div style={{ fontSize: 48 }}>🎁</div>
          <h3 style={{ fontSize: '1.5rem', margin: '12px 0' }}>You're all set!</h3>
          <p className="muted">You've reached a total rating of 5. Thank you for being part of the celebration.</p>
        </div>
      ) : data.available.length === 0 ? (
        <div className="card muted" style={{ textAlign: 'center', padding: 40 }}>
          No gifts available right now — they may all be claimed. Check back soon.
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 20 }}>
          {data.available.map((g) => {
            const tooBig = data.myTotal + g.rating > 5;
            return (
              <div key={g.id} className="card" style={{ padding: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                {/* Same technique as the thumbnail on My Gifts: background-image
                    + cover always fills the box completely (no purple negative
                    space), at the cost of a small center-crop on photos whose
                    proportions don't match the box exactly — the trade-off
                    that looked better in practice than full-photo letterboxing. */}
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
                    {g.link && <> · <a href={g.link} target="_blank" rel="noreferrer">view</a></>}
                  </div>
                  <div style={{ flex: 1 }} />
                  <button
                    className={tooBig ? 'btn-ghost' : 'btn-primary'}
                    disabled={tooBig || busyId === g.id}
                    onClick={() => claim(g.id)}
                    style={{ width: '100%' }}
                    title={tooBig ? `This would exceed 5 (you need exactly ${data.remaining} more)` : ''}
                  >
                    {busyId === g.id ? 'Claiming…' : tooBig ? `Too high (need ${data.remaining})` : `Claim · ${g.rating}★`}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}