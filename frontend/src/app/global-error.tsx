'use client';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html>
      <body style={{
        margin: 0,
        fontFamily: 'sans-serif',
        background: '#F8FAFC',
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
          <h2 style={{ color: '#0D0F1F', marginBottom: '0.5rem' }}>
            Something went wrong
          </h2>
          <p style={{ color: '#94A3B8', marginBottom: '1.5rem' }}>
            A critical error occurred. Please refresh the page.
          </p>
          <button
            onClick={reset}
            style={{
              background: '#2563EB',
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
