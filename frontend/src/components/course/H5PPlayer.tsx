'use client';

import { useEffect, useRef, useState } from 'react';

interface H5PPlayerProps {
  h5pUrl: string;
}

const H5P_CSS_CDN_URL =
  'https://cdn.jsdelivr.net/npm/h5p-standalone@3.8.0/dist/styles/h5p.css';
const H5P_CSS_LINK_ID = 'h5p-standalone-styles';

function ensureH5PStylesLoaded() {
  if (document.getElementById(H5P_CSS_LINK_ID)) return;
  const link = document.createElement('link');
  link.id = H5P_CSS_LINK_ID;
  link.rel = 'stylesheet';
  link.href = H5P_CSS_CDN_URL;
  document.head.appendChild(link);
}

export default function H5PPlayer({ h5pUrl }: H5PPlayerProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    if (!h5pUrl || !hostRef.current) return;

    ensureH5PStylesLoaded();

    const host = hostRef.current;
    const target = document.createElement('div');

    let cancelled = false;

    host.replaceChildren();
    host.appendChild(target);

    const fullH5pPath = h5pUrl.startsWith('http')
      ? h5pUrl
      : `${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000'}${h5pUrl}`;

    async function loadH5P() {
      try {
        // Dynamic import - only runs in the browser, never during
        // Next.js server-side module evaluation
        const { H5P } = await import('h5p-standalone');

        await new H5P(target, {
          h5pJsonPath: fullH5pPath,
          frameJs:
            'https://cdn.jsdelivr.net/npm/h5p-standalone@3.8.0/dist/frame.bundle.js',
          frameCss:
            'https://cdn.jsdelivr.net/npm/h5p-standalone@3.8.0/dist/styles/h5p.css',
        });

        if (cancelled) {
          target.remove();
        }
      } catch (error) {
        console.error(error);
        if (!cancelled) {
          setErrorMessage('Failed to load H5P activity.');
        }
      }
    }

    loadH5P();

    return () => {
      cancelled = true;
      target.remove();
      if (host) {
        host.replaceChildren();
      }
    };
  }, [h5pUrl]);

  if (errorMessage) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-4 text-sm text-red-600">
        {errorMessage}
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4">
      <div ref={hostRef} style={{ minHeight: '480px' }} />
    </div>
  );
}
