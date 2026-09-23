'use client';

import { useState, useEffect } from 'react';
import api from '@/lib/api';

interface InteractivePlayerProps {
  lessonId: string;
  interactiveUrl: string;
}

export default function InteractivePlayer({
  lessonId,
}: InteractivePlayerProps) {
  const [src, setSrc] = useState('');
  const [isLoaded, setIsLoaded] = useState(false);
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    let cancelled = false;

    const fetchServeToken = async () => {
      try {
        const res = await api.post(
          `/api/lessons/${lessonId}/interactive/token`
        );
        if (cancelled) return;
        const apiUrl = process.env.NEXT_PUBLIC_API_URL ||
          'http://localhost:5000';
        const serveToken = res.data.token;
        setSrc(
          `${apiUrl}/api/lessons/${lessonId}/interactive/serve?token=${encodeURIComponent(serveToken)}`
        );
      } catch {
        if (!cancelled) setHasError(true);
      }
    };

    fetchServeToken();
    return () => { cancelled = true; };
  }, [lessonId]);

  if (hasError) {
    return (
      <div className="rounded-xl border border-red-200
        bg-red-50 px-4 py-8 text-sm text-red-600 text-center">
        Failed to load interactive content.
      </div>
    );
  }

  return (
    <div
      className="w-full rounded-xl overflow-hidden border
        border-slate-200 relative bg-white"
      style={{ minHeight: '500px' }}
    >
      {(!src || !isLoaded) && (
        <div className="absolute inset-0 flex items-center
          justify-center bg-slate-50">
          <div className="animate-spin rounded-full h-8 w-8
            border-2 border-[#E2E8F0] border-t-[#2563EB]" />
        </div>
      )}
      {src && (
        <iframe
          src={src}
          className="w-full border-0"
          style={{
            minHeight: '500px',
            opacity: isLoaded ? 1 : 0,
            transition: 'opacity 0.3s ease',
          }}
          onLoad={() => setIsLoaded(true)}
          onError={() => setHasError(true)}
          title="Interactive Content"
          allow="fullscreen"
          sandbox="allow-scripts allow-forms allow-popups"
        />
      )}
    </div>
  );
}
