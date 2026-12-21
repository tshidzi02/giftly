// Simple, recognisable SVG avatars generated from a palette + shape set.
const AV = [
  { id: 'fox', bg: '#ff6b6b', emoji: '🦊' },
  { id: 'panda', bg: '#6d3f86', emoji: '🐼' },
  { id: 'owl', bg: '#f4b740', emoji: '🦉' },
  { id: 'cat', bg: '#3aa76d', emoji: '🐱' },
  { id: 'bear', bg: '#4a2a5c', emoji: '🐻' },
  { id: 'frog', bg: '#2a9d8f', emoji: '🐸' },
  { id: 'koala', bg: '#8a7d92', emoji: '🐨' },
  { id: 'penguin', bg: '#264653', emoji: '🐧' },
];

export const AVATARS = AV;

export function Avatar({ id, size = 44 }) {
  const a = AV.find((x) => x.id === id) || AV[0];
  return (
    <div
      style={{
        width: size, height: size, borderRadius: '50%', background: a.bg,
        display: 'grid', placeItems: 'center', fontSize: size * 0.5, flexShrink: 0,
        boxShadow: '0 4px 10px -4px rgba(0,0,0,0.3)',
      }}
      aria-label={`${a.id} avatar`}
    >
      {a.emoji}
    </div>
  );
}

export function AvatarPicker({ value, onChange }) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
      {AV.map((a) => (
        <button
          key={a.id}
          type="button"
          onClick={() => onChange(a.id)}
          style={{
            padding: 4, background: 'transparent',
            border: value === a.id ? '3px solid var(--coral)' : '3px solid transparent',
            borderRadius: '50%',
          }}
          aria-pressed={value === a.id}
        >
          <Avatar id={a.id} size={52} />
        </button>
      ))}
    </div>
  );
}
