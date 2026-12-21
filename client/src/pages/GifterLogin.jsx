import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { AvatarPicker } from '../components/Avatars.jsx';

export default function GifterLogin() {
  const { gifterLogin, setGifterAvatar } = useAuth();
  const navigate = useNavigate();
  const [step, setStep] = useState('credentials'); // credentials | avatar
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [avatar, setAvatar] = useState('fox');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setErr(''); setBusy(true);
    try {
      const data = await gifterLogin(email.trim().toLowerCase(), code);
      // If they already chose an avatar before, skip straight in.
      if (data.gifter.avatar) navigate('/g');
      else setStep('avatar');
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };

  const finish = async () => {
    await setGifterAvatar(avatar);
    navigate('/g');
  };

  return (
    <div className="center-screen">
      <div className="card" style={{ width: 440, maxWidth: '100%' }}>
        <Link to="/" className="muted" style={{ fontSize: '0.85rem', textDecoration: 'none' }}>← Home</Link>

        {step === 'credentials' ? (
          <>
            <h1 style={{ fontSize: '2rem', margin: '14px 0 4px', color: 'var(--plum-900)' }}>Join the registry</h1>
            <p className="muted" style={{ marginTop: 0 }}>
              Enter the receiver's email and the unique code they gave you.
            </p>
            <form onSubmit={submit}>
              <div className="field"><label>Receiver's email</label>
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
              <div className="field"><label>Your unique code</label>
                <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())}
                  placeholder="e.g. K7M2QX" maxLength={6}
                  style={{ letterSpacing: 4, fontWeight: 700, textTransform: 'uppercase' }} required /></div>
              {err && <div className="error">{err}</div>}
              <button className="btn-primary" style={{ width: '100%' }} disabled={busy}>
                {busy ? 'Checking…' : 'Enter'}
              </button>
            </form>
          </>
        ) : (
          <>
            <h1 style={{ fontSize: '2rem', margin: '14px 0 4px', color: 'var(--plum-900)' }}>Pick your avatar</h1>
            <p className="muted" style={{ marginTop: 0 }}>This is how others will recognise you.</p>
            <div style={{ margin: '20px 0' }}>
              <AvatarPicker value={avatar} onChange={setAvatar} />
            </div>
            <button className="btn-primary" style={{ width: '100%' }} onClick={finish}>
              That's me — continue
            </button>
          </>
        )}
      </div>
    </div>
  );
}
