import { useState } from 'react';
import { Stars } from './Stars.jsx';

/**
 * Shown after an import runs. Every gift lands unrated; the receiver rates
 * them all here and saves in one go. Nothing hits the registry until
 * "Add all" is pressed.
 *
 * Cross-site duplicates (the same product found under a different link, or
 * even a different store) were already resolved on the server before this
 * component ever sees the result — whichever price was cheaper won, and the
 * pricier saved gift was deleted. The `notes` on the result explain exactly
 * what happened so nothing is silent.
 */
export default function ImportReview({ result, onSave, onCancel }) {
  // Each item starts with no rating — the receiver must choose.
  // Key on a synthetic row id, NOT the plid. A third-party id can be missing
  // or repeated, and if two rows share a key React reuses the same element and
  // clicking one row's stars appears to do nothing (or moves another row).
  const [rows, setRows] = useState(
    result.items.map((it, i) => ({ ...it, _id: `row-${i}`, rating: 0 }))
  );
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const notes = result.notes || [];

  const setRating = (id, rating) =>
    setRows((rs) => rs.map((r) => (r._id === id ? { ...r, rating } : r)));

  const rateAll = (rating) => setRows((rs) => rs.map((r) => ({ ...r, rating })));

  const drop = (id) => setRows((rs) => rs.filter((r) => r._id !== id));

  const unrated = rows.filter((r) => !r.rating).length;

  const save = async () => {
    if (unrated) return setErr(`Rate the remaining ${unrated} gift${unrated === 1 ? '' : 's'} first.`);
    setErr(''); setBusy(true);
    try {
      await onSave(rows);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  const ResolutionBanner = () =>
    notes.length > 0 ? (
      <div style={{
        border: '1.5px solid var(--ok)', background: '#f2fbf6',
        borderRadius: 12, padding: 14, marginBottom: 16,
      }}>
        <strong style={{ fontSize: '0.95rem' }}>
          🔁 Resolved {notes.length} duplicate{notes.length === 1 ? '' : 's'}
        </strong>
        <div style={{ display: 'grid', gap: 8, margin: '10px 0 0' }}>
          {notes.map((n, i) => (
            <div key={i} style={{ fontSize: '0.85rem', lineHeight: 1.5 }}>
              {n.action === 'replaced' ? (
                <>
                  <strong>{n.title}</strong> — matched to something you already had ({n.matchedBy}).
                  Removed the pricier one at{' '}
                  <span style={{ textDecoration: 'line-through' }}>
                    {n.oldPrice ? `R${n.oldPrice}` : 'no price'}
                  </span>{' '}
                  and kept the cheaper one at{' '}
                  <strong style={{ color: 'var(--ok)' }}>R{n.newPrice}</strong>.
                </>
              ) : (
                <>
                  <strong>{n.title}</strong> — matched by {n.matchedBy} to a gift you already have
                  at {n.oldPrice ? `R${n.oldPrice}` : 'no price'}, which was cheaper than the{' '}
                  {n.newPrice ? `R${n.newPrice}` : 'unpriced'} version just found, so it was
                  skipped and nothing changed.
                </>
              )}
            </div>
          ))}
        </div>
      </div>
    ) : null;

  if (!rows.length) {
    return (
      <div className="card" style={{ marginBottom: 20 }}>
        <ResolutionBanner />
        <h3 style={{ fontSize: '1.2rem' }}>Nothing new to add</h3>
        <p className="muted" style={{ marginBottom: 14 }}>
          Every item found is already in your registry.
        </p>
        <button className="btn-ghost" onClick={onCancel}>Close</button>
      </div>
    );
  }

  return (
    <div className="card" style={{ marginBottom: 20 }}>
      <ResolutionBanner />
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
        <div>
          <h3 style={{ fontSize: '1.3rem' }}>Rate these {rows.length} gifts</h3>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: '0.9rem' }}>
            {result.duplicatesSkipped > 0 && (
              <>Skipped {result.duplicatesSkipped} duplicate{result.duplicatesSkipped === 1 ? '' : 's'}. </>
            )}
            {result.failed > 0 && (
              <>{result.failed} item{result.failed === 1 ? '' : 's'} couldn't be read. </>
            )}
            Nothing is saved until you press Add all.
          </p>
          {result.failedSample?.length > 0 && (
            <details style={{ marginTop: 6 }}>
              <summary style={{ fontSize: '0.8rem', cursor: 'pointer', color: 'var(--coral)' }}>
                Why couldn't they be read?
              </summary>
              <ul style={{ margin: '6px 0 0', paddingLeft: 18, fontSize: '0.8rem' }} className="muted">
                {result.failedSample.map((f, i) => (
                  <li key={i}>PLID {f.plid}: {f.reason}</li>
                ))}
                {result.failed > result.failedSample.length && (
                  <li>…and {result.failed - result.failedSample.length} more (same kinds of reasons).</li>
                )}
              </ul>
            </details>
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span className="muted" style={{ fontSize: '0.82rem' }}>Set all to</span>
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} type="button" className="btn-ghost"
              onClick={() => rateAll(n)}
              style={{ padding: '6px 11px', fontSize: '0.85rem' }}>
              {n}★
            </button>
          ))}
        </div>
      </div>

      <div style={{ display: 'grid', gap: 10, marginTop: 18, maxHeight: 460, overflowY: 'auto', overflowX: 'hidden' }}>
        {rows.map((r) => (
          <div key={r._id} style={{
            padding: 14,
            border: `1.5px solid ${r.rating ? 'var(--line)' : 'var(--coral)'}`,
            borderRadius: 12, background: '#fff',
          }}>
            {/* Top: image + title/price */}
            <div style={{ display: 'flex', gap: 12, alignItems: 'center', minWidth: 0 }}>
              <div style={{
                width: 52, height: 52, borderRadius: 10, flexShrink: 0,
                background: r.image ? `url(${r.image}) center/cover` : 'var(--plum-100)',
                display: 'grid', placeItems: 'center', fontSize: 20,
              }}>{!r.image && '🎁'}</div>

              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{
                  fontWeight: 600, fontSize: '0.92rem', lineHeight: 1.35,
                  display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical',
                  overflow: 'hidden',
                }} title={r.title}>
                  {r.title}
                </div>
                <div className="muted" style={{ fontSize: '0.82rem', marginTop: 2 }}>
                  {r.price ? `R${r.price}` : 'No price'}
                </div>
              </div>

              <button type="button" className="btn-ghost"
                onClick={() => drop(r._id)}
                style={{ padding: '6px 12px', fontSize: '0.8rem', flexShrink: 0 }}>
                Skip
              </button>
            </div>

            {/* Bottom: rating, directly under the gift it belongs to */}
            <div style={{
              display: 'flex', alignItems: 'center', gap: 10, marginTop: 10,
              paddingTop: 10, borderTop: '1px solid var(--line)',
            }}>
              <span className="muted" style={{ fontSize: '0.78rem', fontWeight: 600 }}>
                Rating
              </span>
              <Stars value={r.rating} onChange={(v) => setRating(r._id, v)} size={22} />
              {!r.rating && (
                <span style={{ fontSize: '0.75rem', color: 'var(--coral)' }}>needs a rating</span>
              )}
            </div>
          </div>
        ))}
      </div>

      {err && <div className="error" style={{ marginTop: 12 }}>{err}</div>}

      <div style={{ display: 'flex', gap: 12, marginTop: 18, alignItems: 'center' }}>
        <button className="btn-primary" onClick={save} disabled={busy}>
          {busy ? 'Adding…' : `Add all ${rows.length}`}
        </button>
        <button className="btn-ghost" onClick={onCancel} disabled={busy}>Cancel</button>
        {unrated > 0 && (
          <span className="muted" style={{ fontSize: '0.85rem' }}>
            {unrated} still unrated
          </span>
        )}
      </div>
    </div>
  );
}