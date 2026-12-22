// Recruiter demo: /demo?code=XXXX -> signs into a demo host account with a
// sample birthday registry and opens the dashboard. No login page.
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { signInWithCustomToken, signOut } from 'firebase/auth';
import { auth } from '../lib/firebase.js';

export const DEMO_UID = 'recruiter-demo';

export default function Demo() {
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    (async () => {
      try {
        const code = new URLSearchParams(window.location.search).get('code') || '';
        const res = await fetch('/api/demo-login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.token) throw new Error(data.error || 'The demo could not start.');
        try { sessionStorage.setItem('giftly-demo', JSON.stringify({ email: data.gifterEmail, code: data.gifterCode })); } catch { /* ignore */ }
        if (auth.currentUser) await signOut(auth);
        await signInWithCustomToken(auth, data.token);
        navigate('/app', { replace: true });
      } catch (e) {
        setError(e.message || 'The demo could not start.');
      }
    })();
  }, [navigate]);

  return (
    <div className="center-screen">
      <div style={{ textAlign: 'center', maxWidth: 360 }}>
        <div className="serif" style={{ fontSize: '1.8rem' }}>Giftly</div>
        <p style={{ marginTop: 12, color: error ? '#b42318' : undefined }}>
          {error || 'Setting up a sample birthday registry for you…'}
        </p>
      </div>
    </div>
  );
}

// Shown at the top of the host workspace while using the demo account.
export function DemoBar() {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  if (auth.currentUser?.uid !== DEMO_UID) return null;
  let demo = null;
  try { demo = JSON.parse(sessionStorage.getItem('giftly-demo') || 'null'); } catch { /* ignore */ }
  const openGifter = async () => {
    if (!demo) return;
    setBusy(true);
    try {
      const res = await fetch('/api/gifter/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: demo.email, code: demo.code }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not open the gifter view');
      localStorage.setItem('giftly_gifter_session', JSON.stringify({
        gifterId: data.gifter.id, name: data.gifter.name, avatar: data.gifter.avatar, receiverEmail: demo.email, code: demo.code,
      }));
      window.location.assign('/g');
    } catch (e) {
      alert(e.message);
      setBusy(false);
    }
  };
  return (
    <div style={{ background: '#2b1d3a', color: '#fff', padding: '8px 16px', fontSize: 13, display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center' }}>
      <span>Recruiter demo: you're signed in as Thandi, who is turning 25. It resets every time the demo link is opened.</span>
      {demo && (
        <button onClick={openGifter} disabled={busy}
          style={{ background: '#ff6b6b', color: '#fff', border: 0, borderRadius: 999, padding: '4px 12px', cursor: 'pointer' }}>
          {busy ? 'Opening…' : "See it as a gifter (Lerato)"}
        </button>
      )}
      <button onClick={() => navigate('/app/gifts')}
        style={{ background: 'transparent', color: '#fff', border: '1px solid #fff6', borderRadius: 999, padding: '4px 12px', cursor: 'pointer' }}>
        View the gift list
      </button>
    </div>
  );
}
