import { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

const links = [
  { to: '/app', label: 'Dashboard', end: true },
  { to: '/app/setup', label: 'My Profile & Welcome' },
  { to: '/app/gifts', label: 'My Gifts' },
  { to: '/app/gifters', label: 'Gifters & Codes' },
  { to: '/app/preview', label: '👁️ Preview as Gifter' },
];

export default function ReceiverNav() {
  const { logoutReceiver } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);

  const handleLogout = async () => {
    await logoutReceiver();
    navigate('/');
  };

  // Tapping a link on mobile should close the drawer, not leave it open
  // covering the page you just navigated to.
  const closeDrawer = () => setOpen(false);

  return (
    <>
      {/* Mobile-only top bar with hamburger. Hidden on desktop via CSS
          (.receiver-topbar has display:none by default, only becomes
          display:flex under the mobile media query in theme.css). */}
      <div className="receiver-topbar">
        <button
          type="button"
          aria-label="Open menu"
          onClick={() => setOpen(true)}
          style={{
            background: 'transparent', border: 'none', color: '#fff',
            fontSize: '1.6rem', padding: '4px 10px', lineHeight: 1,
          }}
        >
          ☰
        </button>
        <div className="serif" style={{ fontSize: '1.1rem', fontWeight: 900 }}>Giftly</div>
        <div style={{ width: 40 }} aria-hidden="true" /> {/* balances the hamburger so the title stays centered */}
      </div>

      {/* Dimmed backdrop behind the drawer — only present/interactive on mobile */}
      <div
        className={`receiver-backdrop${open ? ' open' : ''}`}
        onClick={() => setOpen(false)}
        aria-hidden={!open}
      />

      <aside className={`receiver-nav${open ? ' open' : ''}`}>
        <div className="serif" style={{ fontSize: '1.5rem', fontWeight: 900, marginBottom: 4 }}>
          Giftly
        </div>
        <div style={{ fontSize: '0.78rem', opacity: 0.6, marginBottom: 28 }}>Receiver workspace</div>

        <nav style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: 1 }}>
          {links.map((l) => (
            <NavLink
              key={l.to}
              to={l.to}
              end={l.end}
              onClick={closeDrawer}
              style={({ isActive }) => ({
                padding: '11px 14px', borderRadius: 12, textDecoration: 'none',
                color: '#fff', fontWeight: 600, fontSize: '0.92rem',
                background: isActive ? 'var(--coral)' : 'transparent',
              })}
            >
              {l.label}
            </NavLink>
          ))}
        </nav>

        <button className="btn-ghost" style={{ color: '#fff', borderColor: 'rgba(255,255,255,0.2)' }} onClick={handleLogout}>
          Sign out
        </button>
      </aside>
    </>
  );
}