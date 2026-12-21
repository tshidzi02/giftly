import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';

export default function Setup() {
  const [form, setForm] = useState({
    display_name: '', dob: '', age_turning: '', occasion: 'Birthday', profile_image: '',
  });
  const [welcomeOptions, setWelcomeOptions] = useState([]);
  const [chosenWelcome, setChosenWelcome] = useState('');
  const [saving, setSaving] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [savedAt, setSavedAt] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    api.getMe().then((m) => {
      if (!m) return;
      setForm({
        display_name: m.display_name || '', dob: m.dob || '',
        age_turning: m.age_turning || '', occasion: m.occasion || 'Birthday',
        profile_image: m.profile_image || '',
      });
      setChosenWelcome(m.welcome_message || '');
    });
  }, []);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const onImage = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1.5 * 1024 * 1024) return setErr('Image must be under 1.5MB.');
    const reader = new FileReader();
    reader.onload = () => setForm((f) => ({ ...f, profile_image: reader.result }));
    reader.readAsDataURL(file);
  };

  const save = async () => {
    setSaving(true); setErr('');
    try {
      await api.updateMe({ ...form, age_turning: Number(form.age_turning) || null, welcome_message: chosenWelcome });
      setSavedAt(new Date().toLocaleTimeString());
    } catch (e) { setErr(e.message); } finally { setSaving(false); }
  };

  const generate = async () => {
    setGenerating(true); setErr('');
    try {
      // Persist current details first so the AI uses them.
      await api.updateMe({ ...form, age_turning: Number(form.age_turning) || null });
      const { options } = await api.generateWelcome();
      setWelcomeOptions(options);
    } catch (e) { setErr(e.message); } finally { setGenerating(false); }
  };

  return (
    <div style={{ maxWidth: 760 }}>
      <span className="pill pill-plum">Hidden from gifters</span>
      <h1 style={{ fontSize: '2.4rem', color: 'var(--plum-900)', margin: '12px 0 6px' }}>Profile & Welcome</h1>
      <p className="muted">Tell us about you. The welcome generator uses this to write the gifters' landing page.</p>

      <div className="card" style={{ marginTop: 20 }}>
        <h3 style={{ fontSize: '1.3rem', marginBottom: 16 }}>Your details</h3>
        <div style={{ display: 'flex', gap: 24, alignItems: 'flex-start', flexWrap: 'wrap' }}>
          <div style={{ textAlign: 'center' }}>
            <div style={{
              width: 120, height: 120, borderRadius: '50%', background: 'var(--plum-100)',
              backgroundImage: form.profile_image ? `url(${form.profile_image})` : 'none',
              backgroundSize: 'cover', backgroundPosition: 'center', display: 'grid', placeItems: 'center',
              fontSize: 40, marginBottom: 10,
            }}>
              {!form.profile_image && '📷'}
            </div>
            <label className="btn-ghost" style={{ display: 'inline-block', cursor: 'pointer', fontSize: '0.85rem' }}>
              Upload photo
              <input type="file" accept="image/*" onChange={onImage} style={{ display: 'none' }} />
            </label>
          </div>

          <div style={{ flex: 1, minWidth: 260 }}>
            <div className="field"><label>Display name</label>
              <input value={form.display_name} onChange={set('display_name')} placeholder="e.g. Thandi" /></div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
              <div className="field"><label>Date of birth</label>
                <input type="date" value={form.dob} onChange={set('dob')} /></div>
              <div className="field"><label>Age turning</label>
                <input type="number" value={form.age_turning} onChange={set('age_turning')} placeholder="30" /></div>
            </div>
            <div className="field"><label>Occasion</label>
              <select value={form.occasion} onChange={set('occasion')}>
                <option>Birthday</option><option>Wedding</option><option>Anniversary</option>
                <option>Graduation</option><option>Baby shower</option><option>Housewarming</option>
              </select>
            </div>
          </div>
        </div>
      </div>

      <div className="card" style={{ marginTop: 20 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <h3 style={{ fontSize: '1.3rem' }}>AI welcome message ✨</h3>
            <p className="muted" style={{ margin: '4px 0 0', fontSize: '0.9rem' }}>
              Generate 3 options, then pick your favourite.
            </p>
          </div>
          <button className="btn-primary" onClick={generate} disabled={generating}>
            {generating ? 'Generating…' : 'Generate options'}
          </button>
        </div>

        {welcomeOptions.length > 0 && (
          <div style={{ display: 'grid', gap: 12, marginTop: 18 }}>
            {welcomeOptions.map((opt, i) => (
              <button key={i} type="button" onClick={() => setChosenWelcome(opt)}
                style={{
                  textAlign: 'left', padding: 16, borderRadius: 14, background: '#fff',
                  border: chosenWelcome === opt ? '2.5px solid var(--coral)' : '1.5px solid var(--line)',
                  fontWeight: 400, color: 'var(--ink)', lineHeight: 1.5,
                }}>
                <span className="pill pill-gold" style={{ marginBottom: 8 }}>Option {i + 1}</span>
                <div>{opt}</div>
              </button>
            ))}
          </div>
        )}

        {chosenWelcome && (
          <div className="field" style={{ marginTop: 18 }}>
            <label>Chosen welcome (editable)</label>
            <textarea rows={4} value={chosenWelcome} onChange={(e) => setChosenWelcome(e.target.value)} />
          </div>
        )}
      </div>

      {err && <div className="error">{err}</div>}
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginTop: 20 }}>
        <button className="btn-primary" onClick={save} disabled={saving}>
          {saving ? 'Saving…' : 'Save everything'}
        </button>
        {savedAt && <span className="muted" style={{ fontSize: '0.88rem' }}>Saved at {savedAt}</span>}
      </div>
    </div>
  );
}
