'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export default function AdminError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('Admin section error:', error);
  }, [error]);

  return (
    <div className="min-h-screen bg-off flex items-center justify-center p-6">
      <div className="bg-white rounded-2xl border border-border shadow-[0_22px_40px_-22px_rgba(40,70,120,.3)] p-8 max-w-md w-full text-center">
        <div className="h-12 w-12 rounded-full bg-red-50 flex items-center justify-center mx-auto mb-4">
          <AlertTriangle className="h-6 w-6 text-red-500" />
        </div>
        <h2 className="text-lg font-semibold text-ink mb-2">
          Something went wrong
        </h2>
        <p className="text-sm text-slate-400 mb-6">
          An error occurred in the admin panel. Your data is safe.
        </p>
        <div className="flex gap-3">
          <Button variant="primary" onClick={reset} className="flex-1">
            <RefreshCw className="h-4 w-4" />
            Try again
          </Button>
          <Link
            href="/admin/dashboard"
            className={cn(buttonVariants({ variant: 'outline-light', size: 'md' }), 'flex-1')}
          >
            Go to dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}
