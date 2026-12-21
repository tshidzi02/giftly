import { useState } from 'react';
import { api } from '../lib/api.js';

const TABS = [
  { id: 'wishlist', label: 'Wishlist link' },
  { id: 'html', label: 'HTML file' },
  { id: 'json', label: 'JSON file' },
  { id: 'urls', label: 'Paste URLs' },
];

export default function ImportPanel({ onResult, onError }) {
  const [tab, setTab] = useState('wishlist');
  const [wishlistUrl, setWishlistUrl] = useState('');
  const [urls, setUrls] = useState('');
  const [fileName, setFileName] = useState('');
  const [busy, setBusy] = useState(false);

  const run = async (fn) => {
    setBusy(true);
    onError('');
    try {
      onResult(await fn());
    } catch (e) {
      onError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const onFile = (kind) => (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 12 * 1024 * 1024) return onError('That file is too big (max 12MB).');
    setFileName(file.name);

    const reader = new FileReader();
    reader.onload = () => run(() => api.importFile(kind, String(reader.result)));
    reader.onerror = () => onError('Could not read that file.');
    reader.readAsText(file);
    e.target.value = ''; // allow re-picking the same file
  };

  return (
    <div className="card" style={{ marginTop: 20, padding: 18 }}>
      <label style={{ marginBottom: 10 }}>Import gifts in bulk</label>

      <div style={{ display: 'flex', gap: 6, marginBottom: 14, flexWrap: 'wrap' }}>
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={tab === t.id ? 'btn-primary' : 'btn-ghost'}
            style={{ padding: '7px 14px', fontSize: '0.85rem' }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'wishlist' && (
        <>
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              type="url"
              value={wishlistUrl}
              onChange={(e) => setWishlistUrl(e.target.value)}
              placeholder="https://www.takealot.com/wishlist/shared/..."
              style={{ flex: 1, minWidth: 0 }}
            />
            <button
              type="button"
              className="btn-primary"
              disabled={busy || !wishlistUrl.trim()}
              onClick={() => run(() => api.importWishlist(wishlistUrl.trim()))}
              style={{ whiteSpace: 'nowrap', padding: '12px 22px' }}
            >
              {busy ? 'Importing…' : 'Import'}
            </button>
          </div>
          <Hint>Reads a publicly shared Takealot wishlist.</Hint>
        </>
      )}

      {tab === 'html' && (
        <>
          <input type="file" accept=".html,.htm,text/html" onChange={onFile('html')} disabled={busy} />
          <Hint>
            Open your cart or wishlist on <strong>any store</strong> (Sony Music, Takealot,
            Amazon…), press <strong>Ctrl+S</strong> → save as "Webpage, Complete", then upload
            the <code>.html</code> file here.
            {fileName && <> Reading <strong>{fileName}</strong>…</>}
          </Hint>
        </>
      )}

      {tab === 'json' && (
        <>
          <input type="file" accept=".json,application/json" onChange={onFile('json')} disabled={busy} />
          <Hint>
            Any JSON containing products — a cart export, an API response, or a file you built
            yourself. We look for <code>title</code>/<code>name</code> plus a price and link.
          </Hint>
        </>
      )}

      {tab === 'urls' && (
        <>
          <textarea
            rows={5}
            value={urls}
            onChange={(e) => setUrls(e.target.value)}
            placeholder={'One product link per line, from any store:\nhttps://store.sonymusic.co.za/products/…\nhttps://www.takealot.com/…/PLID100160399'}
            style={{ fontFamily: 'monospace', fontSize: '0.85rem' }}
          />
          <button
            type="button"
            className="btn-primary"
            disabled={busy || !urls.trim()}
            onClick={() => run(() => api.importFile('urls', urls))}
            style={{ marginTop: 10 }}
          >
            {busy ? 'Importing…' : 'Import these'}
          </button>
          <Hint>Any store. We fetch each page and read its title, price and image.</Hint>
        </>
      )}

      <p className="muted" style={{ fontSize: '0.78rem', marginTop: 10, marginBottom: 0 }}>
        Duplicates are skipped. If the same gift shows up cheaper, we keep the lower price.
      </p>
    </div>
  );
}

function Hint({ children }) {
  return (
    <p className="muted" style={{ fontSize: '0.8rem', marginTop: 8, marginBottom: 0, lineHeight: 1.5 }}>
      {children}
    </p>
  );
}
