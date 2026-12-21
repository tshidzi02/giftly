import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

export default function ReceiverLogin() {
  const { loginEmail, loginGoogle } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setErr(''); setBusy(true);
    try {
      await loginEmail(email, pw);
      navigate('/app');
    } catch (e) { setErr(humanize(e)); } finally { setBusy(false); }
  };
  const google = async () => {
    setErr('');
    try { await loginGoogle(); navigate('/app'); } catch (e) { setErr(humanize(e)); }
  };

  return (
    <div className="center-screen">
      <div className="card" style={{ width: 420, maxWidth: '100%' }}>
        <Link to="/" className="muted" style={{ fontSize: '0.85rem', textDecoration: 'none' }}>← Home</Link>
        <h1 style={{ fontSize: '2rem', margin: '14px 0 4px', color: 'var(--plum-900)' }}>Welcome back</h1>
        <p className="muted" style={{ marginTop: 0 }}>Sign in to your registry.</p>

        <button className="btn-google" onClick={google}><GoogleIcon /> Continue with Google</button>
        <Divider />

        <form onSubmit={submit}>
          <div className="field">
            <label>Email</label>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </div>
          <div className="field">
            <label>Password</label>
            <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} required />
          </div>
          {err && <div className="error">{err}</div>}
          <button className="btn-primary" style={{ width: '100%' }} disabled={busy}>
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
        <p className="muted" style={{ textAlign: 'center', marginTop: 18, fontSize: '0.9rem' }}>
          New here? <Link to="/receiver/register">Create an account</Link>
        </p>
      </div>
    </div>
  );
}

export function Divider() {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '18px 0' }}>
      <div style={{ flex: 1, height: 1, background: 'var(--line)' }} />
      <span className="muted" style={{ fontSize: '0.8rem' }}>or</span>
      <div style={{ flex: 1, height: 1, background: 'var(--line)' }} />
    </div>
  );
}
export function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48">
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.6l6.7-6.7C35.6 2.4 30.2 0 24 0 14.6 0 6.4 5.4 2.5 13.3l7.8 6.1C12.2 13.3 17.6 9.5 24 9.5z"/>
      <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.5 3-2.2 5.5-4.7 7.2l7.3 5.7c4.3-3.9 6.7-9.7 6.7-17.4z"/>
      <path fill="#FBBC05" d="M10.3 28.6c-.5-1.5-.8-3-.8-4.6s.3-3.1.8-4.6l-7.8-6.1C.9 16.5 0 20.1 0 24s.9 7.5 2.5 10.7l7.8-6.1z"/>
      <path fill="#34A853" d="M24 48c6.2 0 11.4-2 15.2-5.5l-7.3-5.7c-2 1.4-4.6 2.2-7.9 2.2-6.4 0-11.8-3.8-13.7-9.4l-7.8 6.1C6.4 42.6 14.6 48 24 48z"/>
    </svg>
  );
}
function humanize(e) {
  const m = (e?.message || '').toLowerCase();
  if (m.includes('invalid-credential') || m.includes('wrong-password') || m.includes('user-not-found'))
    return 'Wrong email or password.';
  if (m.includes('too-many-requests')) return 'Too many attempts. Try again shortly.';
  if (m.includes('popup-closed')) return 'Google sign-in was cancelled.';
  return e?.message || 'Something went wrong.';
}
