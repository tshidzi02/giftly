import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { Divider, GoogleIcon } from './ReceiverLogin.jsx';

export default function ReceiverRegister() {
  const { registerEmail, loginGoogle } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setErr('');
    if (pw.length < 6) return setErr('Password must be at least 6 characters.');
    if (pw !== pw2) return setErr('Passwords do not match.');
    setBusy(true);
    try {
      await registerEmail(email, pw);
      navigate('/app/setup');
    } catch (e) {
      const m = (e?.message || '').toLowerCase();
      setErr(m.includes('email-already-in-use') ? 'That email already has an account.' : e.message);
    } finally { setBusy(false); }
  };
  const google = async () => {
    setErr('');
    try { await loginGoogle(); navigate('/app/setup'); } catch (e) { setErr(e.message); }
  };

  return (
    <div className="center-screen">
      <div className="card" style={{ width: 420, maxWidth: '100%' }}>
        <Link to="/" className="muted" style={{ fontSize: '0.85rem', textDecoration: 'none' }}>← Home</Link>
        <h1 style={{ fontSize: '2rem', margin: '14px 0 4px', color: 'var(--plum-900)' }}>Create your registry</h1>
        <p className="muted" style={{ marginTop: 0 }}>Start curating in minutes.</p>

        <button className="btn-google" onClick={google}><GoogleIcon /> Continue with Google</button>
        <Divider />

        <form onSubmit={submit}>
          <div className="field"><label>Email</label>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
          <div className="field"><label>Password</label>
            <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} required /></div>
          <div className="field"><label>Confirm password</label>
            <input type="password" value={pw2} onChange={(e) => setPw2(e.target.value)} required /></div>
          {err && <div className="error">{err}</div>}
          <button className="btn-primary" style={{ width: '100%' }} disabled={busy}>
            {busy ? 'Creating…' : 'Create account'}
          </button>
        </form>
        <p className="muted" style={{ textAlign: 'center', marginTop: 18, fontSize: '0.9rem' }}>
          Already have one? <Link to="/receiver/login">Sign in</Link>
        </p>
      </div>
    </div>
  );
}
