export function Stars({ value, max = 5, onChange, size = 22 }) {
  return (
    <div style={{ display: 'inline-flex', gap: 3 }} role="group" aria-label="rating">
      {Array.from({ length: max }, (_, i) => {
        const filled = i < value;
        const star = (
          <span
            style={{
              fontSize: size,
              lineHeight: 1,
              color: filled ? 'var(--gold)' : 'var(--line)',
              pointerEvents: 'none', // clicks land on the button, never the glyph
            }}
          >
            ★
          </span>
        );

        return onChange ? (
          <button
            key={i}
            type="button"
            onClick={(e) => {
              // Guard against the click bubbling into a parent form/submit.
              e.preventDefault();
              e.stopPropagation();
              onChange(i + 1);
            }}
            style={{
              background: 'none',
              border: 'none',
              padding: 2,
              margin: 0,
              cursor: 'pointer',
              lineHeight: 0,
            }}
            aria-label={`${i + 1} of ${max}`}
          >
            {star}
          </button>
        ) : (
          <span key={i}>{star}</span>
        );
      })}
    </div>
  );
}
