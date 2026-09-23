'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { AlertTriangle, RefreshCw } from 'lucide-react';

export default function LearnerError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('Learner section error:', error);
  }, [error]);

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
      <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-sm p-8 max-w-md w-full text-center">
        <div className="h-12 w-12 rounded-full bg-red-50 flex items-center justify-center mx-auto mb-4">
          <AlertTriangle className="h-6 w-6 text-red-500" />
        </div>
        <h2 className="text-lg font-semibold text-[#0D0F1F] mb-2">
          Something went wrong
        </h2>
        <p className="text-sm text-slate-400 mb-6">
          An error occurred while loading this page. Your progress has been saved.
        </p>
        <div className="flex gap-3">
          <button
            onClick={reset}
            className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl bg-[#2563EB] text-white text-sm font-medium hover:bg-[#1D4ED8] transition-colors"
          >
            <RefreshCw className="h-4 w-4" />
            Try again
          </button>
          <Link
            href="/learner/dashboard"
            className="flex-1 py-2.5 rounded-xl border border-[#E2E8F0] text-sm font-medium text-slate-600 hover:border-slate-300 transition-colors text-center"
          >
            My dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}
