import { useNavigate } from 'react-router-dom';

export default function Home() {
  const navigate = useNavigate();
  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      {/* floating gift tags as ambient signature */}
      <div aria-hidden style={{ position: 'fixed', inset: 0, overflow: 'hidden', pointerEvents: 'none', zIndex: 0 }}>
        {['🎁', '🎀', '✨', '🎂', '🎈'].map((e, i) => (
          <div key={i} style={{
            position: 'absolute', fontSize: 40, opacity: 0.18,
            top: `${[12, 70, 30, 80, 50][i]}%`, left: `${[8, 85, 60, 20, 40][i]}%`,
          }}>{e}</div>
        ))}
      </div>

      <header className="container" style={{ padding: '28px 24px', position: 'relative', zIndex: 1 }}>
        <span className="serif" style={{ fontSize: '1.6rem', fontWeight: 900, color: 'var(--plum-900)' }}>
          Giftly
        </span>
      </header>

      <main className="container" style={{ flex: 1, display: 'grid', placeItems: 'center', position: 'relative', zIndex: 1 }}>
        <div style={{ textAlign: 'center', maxWidth: 720, paddingBottom: 60 }}>
          <span className="pill pill-gold" style={{ marginBottom: 20 }}>The wishlist that picks itself</span>
          <h1 style={{ fontSize: 'clamp(2.6rem, 6vw, 4.4rem)', color: 'var(--plum-900)', marginBottom: 18 }}>
            Gifts they'll love,<br />chosen without the chaos.
          </h1>
          <p className="muted" style={{ fontSize: '1.15rem', maxWidth: 560, margin: '0 auto 40px' }}>
            Curate exactly what you want. Invite the people who care. Everyone sees what's still
            available — never who's buying what.
          </p>

          <div className="card" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20, textAlign: 'left', maxWidth: 640, margin: '0 auto' }}>
            <RoleCard
              tag="I'm celebrating"
              title="Receiver"
              body="Build your registry, invite gifters, generate a welcome."
              cta="Continue as Receiver"
              onClick={() => navigate('/receiver/login')}
              primary
            />
            <RoleCard
              tag="I'm gifting"
              title="Gifter"
              body="Got an email + code? Jump in and claim a gift."
              cta="Continue as Gifter"
              onClick={() => navigate('/gifter/login')}
            />
          </div>
        </div>
      </main>
    </div>
  );
}

function RoleCard({ tag, title, body, cta, onClick, primary }) {
  return (
    <div style={{
      border: '1px solid var(--line)', borderRadius: 'var(--radius)', padding: 22,
      background: primary ? 'var(--plum-100)' : '#fff', display: 'flex', flexDirection: 'column', gap: 8,
    }}>
      <span className={`pill ${primary ? 'pill-plum' : 'pill-gold'}`} style={{ alignSelf: 'flex-start' }}>{tag}</span>
      <h3 style={{ fontSize: '1.5rem', color: 'var(--plum-900)' }}>{title}</h3>
      <p className="muted" style={{ margin: 0, fontSize: '0.92rem', flex: 1 }}>{body}</p>
      <button className={primary ? 'btn-primary' : 'btn-ghost'} onClick={onClick} style={{ marginTop: 8 }}>
        {cta}
      </button>
    </div>
  );
}
