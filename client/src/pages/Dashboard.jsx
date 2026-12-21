import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api.js';

export default function Dashboard() {
  const [me, setMe] = useState(null);
  const [gifts, setGifts] = useState([]);
  const [gifters, setGifters] = useState([]);

  useEffect(() => {
    Promise.all([api.getMe(), api.listGifts(), api.listGifters()])
      .then(([m, g, gf]) => { setMe(m); setGifts(g); setGifters(gf); })
      .catch(console.error);
  }, []);

  const claimed = gifts.filter((g) => g.claimed_by).length;
  const ratingTotal = gifts.reduce((s, g) => s + g.rating, 0);

  return (
    <div>
      <h1 style={{ fontSize: '2.4rem', color: 'var(--plum-900)' }}>
        Hi{me?.display_name ? `, ${me.display_name}` : ''} 👋
      </h1>
      <p className="muted" style={{ fontSize: '1.05rem' }}>Here's how your registry is shaping up.</p>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 18, margin: '28px 0' }}>
        <Stat label="Gifts listed" value={gifts.length} />
        <Stat label="Claimed" value={claimed} accent />
        <Stat label="Gifters invited" value={gifters.length} />
        <Stat label="Total rating pool" value={ratingTotal} />
      </div>

      {!me?.welcome_message && (
        <div className="card" style={{ background: 'var(--coral-soft)', borderColor: 'var(--coral)', marginBottom: 18 }}>
          <strong>Finish your setup.</strong> Add your details and generate a welcome message so gifters
          get a warm landing page. <Link to="/app/setup">Go to setup →</Link>
        </div>
      )}

      <div className="card">
        <h3 style={{ fontSize: '1.3rem', marginBottom: 10 }}>Quick actions</h3>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <Link to="/app/gifts"><button className="btn-primary">Add a gift</button></Link>
          <Link to="/app/gifters"><button className="btn-ghost">Invite a gifter</button></Link>
          <Link to="/app/setup"><button className="btn-ghost">Edit welcome page</button></Link>
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value, accent }) {
  return (
    <div className="card" style={{ padding: 20 }}>
      <div className="serif" style={{ fontSize: '2.6rem', fontWeight: 900, color: accent ? 'var(--coral)' : 'var(--plum-900)' }}>
        {value}
      </div>
      <div className="muted" style={{ fontSize: '0.85rem', fontWeight: 600 }}>{label}</div>
    </div>
  );
}
