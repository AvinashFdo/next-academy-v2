'use client';

import { createContext, useContext, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import Logo from '@/components/common/Logo';

// The checkout pages share one deliberately minimal header: the logo, and — on
// the review page only — a "Back to course" button. The public navbar and
// footer are NOT shown (the checkout route group sits outside (public)).

const BackLinkContext = createContext<(href: string | null) => void>(() => undefined);

// Called by a checkout page to put a "Back to course" button in the shared header.
export function useCheckoutBackLink(href: string | null) {
  const setBackHref = useContext(BackLinkContext);
  useEffect(() => {
    setBackHref(href);
    return () => setBackHref(null);
  }, [href, setBackHref]);
}

export default function CheckoutChrome({ children }: { children: React.ReactNode }) {
  const [backHref, setBackHref] = useState<string | null>(null);

  return (
    <BackLinkContext.Provider value={setBackHref}>
      <div className="min-h-screen bg-off text-ink">
        <header className="bg-white border-b border-border">
          <div className="max-w-[1120px] mx-auto px-4 sm:px-7 py-2.5 min-h-16 flex items-center justify-between gap-3">
            <Logo variant="horizontal" className="h-[38px]" />
            {backHref && (
              <Link
                href={backHref}
                className={cn(buttonVariants({ variant: 'outline-light' }), 'hover:bg-header')}
              >
                <ArrowLeft className="h-4 w-4" />
                Back to course
              </Link>
            )}
          </div>
        </header>
        {children}
      </div>
    </BackLinkContext.Provider>
  );
}
