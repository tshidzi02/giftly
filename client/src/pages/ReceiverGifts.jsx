import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { Stars } from '../components/Stars.jsx';
import ImportReview from '../components/ImportReview.jsx';
import ImportPanel from '../components/ImportPanel.jsx';

// Titles that are obviously the site's boilerplate, not a product name.
const looksGeneric = (t = '', site = '') => {
  const s = t.toLowerCase();
  return (
    !t ||
    /online shopping|home ?page|welcome to|^shop\b/.test(s) ||
    (site && s.startsWith(site.toLowerCase()) && s.includes(':'))
  );
};

export default function ReceiverGifts() {
  const [gifts, setGifts] = useState([]);
  const [form, setForm] = useState({ title: '', link: '', image: '', price: '', rating: 3 });
  const [editingId, setEditingId] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const [importResult, setImportResult] = useState(null);
  const [importMsg, setImportMsg] = useState('');

  const [fetching, setFetching] = useState(false);
  const [note, setNote] = useState('');
  const [warn, setWarn] = useState('');

  // The server already returns gifts sorted by `priority` (most wanted
  // first) — the arrows below just move items within this list and persist
  // the new order, nothing here re-sorts on its own.
  const load = () => api.listGifts().then(setGifts).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const onImage = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1.5 * 1024 * 1024) return setErr('Image must be under 1.5MB.');
    const r = new FileReader();
    r.onload = () => setForm((f) => ({ ...f, image: r.result }));
    r.readAsDataURL(file);
  };

  const fetchDetails = async () => {
    if (!form.link.trim()) return setErr('Paste a link first.');
    setErr(''); setNote(''); setWarn(''); setFetching(true);
    try {
      const d = await api.previewGift(form.link.trim());

      setForm((f) => ({
        ...f,
        title: d.title || f.title,
        image: d.image || f.image,   // a remote URL is fine — we just render it
        price: d.price != null ? String(d.price) : f.price,
        link: d.link || f.link,
      }));

      if (looksGeneric(d.title, d.siteName)) {
        setWarn(
          `${d.siteName || 'That site'} loads its product details with JavaScript, so we only got its ` +
          `generic page title. Please correct the title${d.price == null ? ' and price' : ''} below.`
        );
      } else {
        const missing = [!d.image && 'image', d.price == null && 'price'].filter(Boolean);
        setNote(
          missing.length
            ? `Got the title from ${d.siteName}. Add the ${missing.join(' and ')} yourself.`
            : `Filled in from ${d.siteName}. Check it, then set a rating.`
        );
      }
    } catch (e) {
      setErr(e.message);
    } finally {
      setFetching(false);
    }
  };

  const saveImported = async (rows) => {
    const { added, skipped } = await api.bulkAddGifts(
      rows.map(({ title, link, image, price, rating }) => ({ title, link, image, price, rating }))
    );
    setImportResult(null);
    setImportMsg(
      `Added ${added} gift${added === 1 ? '' : 's'}` +
      (skipped ? `, skipped ${skipped} duplicate${skipped === 1 ? '' : 's'}.` : '.')
    );
    load();
  };

  const add = async (e) => {
    e.preventDefault();
    setErr(''); setBusy(true);
    try {
      const payload = { ...form, price: Number(form.price) || 0, rating: Number(form.rating) };
      if (editingId) {
        await api.updateGift(editingId, payload);
      } else {
        await api.addGift(payload);
      }
      setForm({ title: '', link: '', image: '', price: '', rating: 3 });
      setEditingId(null);
      setNote(''); setWarn('');
      load();
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };

  const remove = async (id) => { await api.removeGift(id); load(); };

  const startEdit = (g) => {
    setEditingId(g.id);
    setForm({
      title: g.title || '',
      link: g.link || '',
      image: g.image || '',
      price: g.price != null ? String(g.price) : '',
      rating: g.rating || 3,
    });
    setNote(''); setWarn(''); setErr('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const cancelEdit = () => {
    setEditingId(null);
    setForm({ title: '', link: '', image: '', price: '', rating: 3 });
    setNote(''); setWarn(''); setErr('');
  };

  // Swap the gift at `index` with its neighbor and persist the FULL new
  // order in one call. Updates the on-screen list immediately (optimistic),
  // and re-loads from the server if the save fails so the two never drift.
  const move = async (index, direction) => {
    const target = index + direction;
    if (target < 0 || target >= gifts.length) return;
    const reordered = [...gifts];
    [reordered[index], reordered[target]] = [reordered[target], reordered[index]];
    setGifts(reordered);
    try {
      await api.reorderGifts(reordered.map((g) => g.id));
    } catch (e) {
      setErr(e.message);
      load();
    }
  };

  // Type an exact 1-based position instead of clicking arrows repeatedly.
  // Pulls the gift out of its current spot and reinserts it at the typed
  // position, clamped to a valid range.
  const moveTo = async (index, newPositionOneBased) => {
    if (!Number.isFinite(newPositionOneBased)) return;
    const target = Math.max(1, Math.min(gifts.length, Math.floor(newPositionOneBased))) - 1;
    if (target === index) return;
    const reordered = [...gifts];
    const [item] = reordered.splice(index, 1);
    reordered.splice(target, 0, item);
    setGifts(reordered);
    try {
      await api.reorderGifts(reordered.map((g) => g.id));
    } catch (e) {
      setErr(e.message);
      load();
    }
  };

  return (
    <div>
      <span className="pill pill-plum">Hidden from gifters</span>
      <h1 style={{ fontSize: 'clamp(1.6rem, 5vw, 2.4rem)', color: 'var(--plum-900)', margin: '12px 0 6px' }}>
        My Gifts
      </h1>
      <p className="muted">Paste a link and we'll fill in the details. You set the rating.</p>

      <ImportPanel
        onResult={(r) => { setImportResult(r); setImportMsg(''); }}
        onError={setErr}
      />

      {importMsg && (
        <p style={{ fontSize: '0.88rem', marginTop: 10, color: 'var(--ok)' }}>{importMsg}</p>
      )}

      {importResult && (
        <div style={{ marginTop: 20 }}>
          <ImportReview
            result={importResult}
            onSave={saveImported}
            onCancel={() => setImportResult(null)}
          />
        </div>
      )}

      {/* auto-fit + minmax: as many columns as fit, collapsing to one on narrow
          (phone) screens, instead of a hardcoded 360px column that never shrinks */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
        gap: 24, marginTop: 20, alignItems: 'start',
      }}>
        <form className="card" onSubmit={add} style={{ minWidth: 0 }}>
          <h3 style={{ fontSize: '1.2rem', marginBottom: 14 }}>
            {editingId ? 'Edit gift' : 'Add a gift'}
          </h3>

          <div className="field">
            <label>Link</label>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <input type="url" value={form.link} onChange={set('link')}
                placeholder="Paste a product link" style={{ flex: '1 1 180px', minWidth: 0 }} />
              <button type="button" className="btn-ghost" onClick={fetchDetails}
                disabled={fetching || !form.link.trim()}
                style={{ padding: '10px 14px', whiteSpace: 'nowrap' }}>
                {fetching ? 'Fetching…' : 'Fetch'}
              </button>
            </div>
            {note && <p className="muted" style={{ fontSize: '0.8rem', marginTop: 6 }}>{note}</p>}
            {warn && (
              <p style={{ fontSize: '0.8rem', marginTop: 6, color: 'var(--plum-700)',
                          background: 'var(--plum-100)', padding: '8px 10px', borderRadius: 8 }}>
                {warn}
              </p>
            )}
          </div>

          <div className="field">
            <label>Title</label>
            <input value={form.title} onChange={set('title')}
              placeholder="Noise-cancelling headphones" required style={{ width: '100%', minWidth: 0 }} />
          </div>

          <div className="field">
            <label>Price</label>
            <input type="number" step="0.01" value={form.price} onChange={set('price')}
              placeholder="1200" style={{ width: '100%', minWidth: 0 }} />
          </div>

          {/* Image: show whatever we have (remote URL or uploaded file).
              Only ask for an upload when there's nothing. */}
          <div className="field">
            <label>Image</label>
            {form.image ? (
              <div>
                <img src={form.image} alt=""
                  style={{ width: '100%', borderRadius: 10, maxHeight: 160, objectFit: 'cover' }}
                  onError={() => {
                    setForm((f) => ({ ...f, image: '' }));
                    setWarn('That image could not be loaded. Upload one instead.');
                  }} />
                <button type="button" className="btn-ghost"
                  onClick={() => setForm((f) => ({ ...f, image: '' }))}
                  style={{ padding: '7px 12px', fontSize: '0.82rem', marginTop: 8 }}>
                  Use a different image
                </button>
              </div>
            ) : (
              <>
                <input type="file" accept="image/*" onChange={onImage} style={{ width: '100%' }} />
                <p className="muted" style={{ fontSize: '0.78rem', marginTop: 6 }}>
                  Fetch a link above to pull the image in automatically.
                </p>
              </>
            )}
          </div>

          <div className="field">
            <label>Rating (gifter must reach a total of 5)</label>
            <Stars value={Number(form.rating)} onChange={(v) => setForm((f) => ({ ...f, rating: v }))} />
            <p className="muted" style={{ fontSize: '0.8rem', marginTop: 6 }}>
              A rating-5 gift must be bought alone. A rating-1 gift leaves 4 points to fill.
            </p>
          </div>

          {err && <div className="error">{err}</div>}
          <button className="btn-primary" style={{ width: '100%' }} disabled={busy}>
            {busy ? (editingId ? 'Saving…' : 'Adding…') : (editingId ? 'Save changes' : 'Add gift')}
          </button>
          {editingId && (
            <button type="button" className="btn-ghost" style={{ width: '100%', marginTop: 8 }}
              onClick={cancelEdit}>
              Cancel edit
            </button>
          )}
        </form>

        <div style={{ display: 'grid', gap: 14, minWidth: 0 }}>
          {gifts.length > 0 && (
            <p className="muted" style={{ fontSize: '0.85rem', margin: '0 0 -4px' }}>
              Ranked by how much you want them — use ▲ ▼, or type a position and press Enter. This is just for you; gifters never see it.
            </p>
          )}
          {err && <div className="card error" style={{ marginBottom: 0 }}>{err}</div>}
          {gifts.length === 0 && <div className="card muted">No gifts yet. Add your first on the left.</div>}
          {gifts.map((g, i) => (
            <div key={g.id} className="card" style={{
              display: 'flex', gap: 16, alignItems: 'center', padding: 16, flexWrap: 'wrap',
            }}>
              {/* Up/down reordering — chosen over drag-and-drop since it's
                  far more reliable on touch devices (phone/iPad), which is
                  where a lot of this app actually gets used. The number
                  input lets you jump straight to a position instead of
                  clicking arrows repeatedly for a long list. */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 3, flexShrink: 0, alignItems: 'center' }}>
                <button className="btn-ghost" style={{ padding: '3px 9px', fontSize: '0.75rem', lineHeight: 1 }}
                  onClick={() => move(i, -1)} disabled={i === 0} title="Want this more — move up">
                  ▲
                </button>
                <input
                  key={`${g.id}-pos-${i}`}
                  type="number"
                  min={1}
                  max={gifts.length}
                  defaultValue={i + 1}
                  onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                  onBlur={(e) => moveTo(i, parseInt(e.target.value, 10))}
                  title="Type a position and press Enter"
                  style={{
                    width: 40, textAlign: 'center', padding: '3px 2px', fontSize: '0.75rem',
                    fontWeight: 700, border: '1.5px solid var(--line)', borderRadius: 6,
                  }}
                />
                <button className="btn-ghost" style={{ padding: '3px 9px', fontSize: '0.75rem', lineHeight: 1 }}
                  onClick={() => move(i, 1)} disabled={i === gifts.length - 1} title="Want this less — move down">
                  ▼
                </button>
              </div>

              <div style={{
                width: 72, height: 72, borderRadius: 12, flexShrink: 0,
                background: g.image ? `url(${g.image}) center/cover` : 'var(--plum-100)',
                display: 'grid', placeItems: 'center', fontSize: 26,
              }}>{!g.image && '🎁'}</div>
              <div style={{ flex: '1 1 180px', minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <strong style={{ fontSize: '1.05rem', wordBreak: 'break-word' }}>{g.title}</strong>
                  <Stars value={g.rating} size={15} />
                </div>
                <div className="muted" style={{ fontSize: '0.88rem', marginTop: 2 }}>
                  {g.price ? `R${g.price}` : 'No price'} ·{' '}
                  {g.link ? <a href={g.link} target="_blank" rel="noreferrer">view link</a> : 'no link'}
                </div>
                <div style={{ marginTop: 6 }}>
                  {g.claimed_by
                    ? <span className="pill pill-gold">Claimed by {g.claimed_by_name}</span>
                    : <span className="pill pill-plum">Available</span>}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
                <button className="btn-ghost" style={{ padding: '8px 14px' }} onClick={() => startEdit(g)}>
                  Edit
                </button>
                <button className="btn-ghost" style={{ padding: '8px 14px' }} onClick={() => remove(g.id)}>
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}