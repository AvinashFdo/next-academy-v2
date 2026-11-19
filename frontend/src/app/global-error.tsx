'use client';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  // This replaces the whole layout, so Tailwind classes are not available: the inline values
  // below match the design tokens (off #F7F9FC, ink #161B26, muted #525B6B, accent #2F6FDB).
  return (
    <html>
      <body style={{
        margin: 0,
        fontFamily: 'sans-serif',
        background: '#F7F9FC',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: '100vh',
      }}>
        <div style={{
          textAlign: 'center',
          padding: '2rem',
          maxWidth: '400px',
        }}>
          <h2 style={{ color: '#161B26', marginBottom: '0.5rem' }}>
            Something went wrong
          </h2>
          <p style={{ color: '#525B6B', marginBottom: '1.5rem' }}>
            A critical error occurred. Please refresh the page.
          </p>
          <button
            onClick={reset}
            style={{
              background: '#2F6FDB',
              color: 'white',
              border: 'none',
              boxSizing: 'border-box',
              height: '40px',
              padding: '0 1rem',
              borderRadius: '11px',
              cursor: 'pointer',
              fontSize: '0.875rem',
              fontWeight: 600,
            }}
          >
            Try again
          </button>
        </div>
      </body>
    </html>
  );
}
