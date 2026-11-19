'use client';

import { useEffect, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface TocItem {
  id: string;
  title: string;
}

// Table of contents for a legal page. On wide screens it is a sticky list that marks the
// section being read (IntersectionObserver); on narrow screens it is an "On this page"
// disclosure above the article.
export default function LegalToc({ items }: { items: TocItem[] }) {
  const [active, setActive] = useState(items[0]?.id ?? '');
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const elements = items.map((i) => document.getElementById(i.id)).filter((el): el is HTMLElement => !!el);
    if (!('IntersectionObserver' in window) || elements.length === 0) return;
    const observer = new IntersectionObserver(
      (entries) => {
        // The topmost heading inside the band under the sticky header is "current".
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActive(visible[0].target.id);
      },
      { rootMargin: '-84px 0px -70% 0px' }
    );
    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [items]);

  // Honour a link like /terms#terms-reviews on load.
  useEffect(() => {
    const hash = window.location.hash.slice(1);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (hash && items.some((i) => i.id === hash)) setActive(hash);
  }, [items]);

  const list = (onPick?: () => void) => (
    <ol className="flex flex-col">
      {items.map((item, i) => {
        const isActive = item.id === active;
        return (
          <li key={item.id}>
            <a
              href={`#${item.id}`}
              onClick={onPick}
              aria-current={isActive ? 'location' : undefined}
              className={cn(
                'block border-l-2 py-2 pl-3.5 pr-2 text-sm font-semibold leading-snug transition-colors',
                isActive ? 'border-accent bg-tint text-ink' : 'border-border text-muted hover:text-ink'
              )}
            >
              <span className="mr-1.5 tabular-nums text-subtle">{i + 1}.</span>
              {item.title}
            </a>
          </li>
        );
      })}
    </ol>
  );

  return (
    <>
      {/* Mobile: disclosure */}
      <div className="min-[901px]:hidden">
        <button
          type="button"
          aria-expanded={open}
          aria-controls="legal-toc-panel"
          onClick={() => setOpen((o) => !o)}
          className="flex h-12 w-full items-center justify-between rounded-control border border-border-strong bg-white px-4 text-left text-sm font-bold text-ink focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-accent/30"
        >
          <span>On this page <span className="font-semibold text-subtle">&middot; {items.length} sections</span></span>
          <ChevronDown className={cn('size-4 transition-transform', open && 'rotate-180')} aria-hidden="true" />
        </button>
        <nav id="legal-toc-panel" aria-label="On this page" hidden={!open} className="mt-2 rounded-control border border-border bg-white p-2">
          {list(() => setOpen(false))}
        </nav>
      </div>

      {/* Desktop: sticky list */}
      <nav aria-label="On this page" className="sticky top-[84px] self-start max-[900px]:hidden">
        {list()}
        <a href="#top" className="mt-4 inline-block pl-3.5 text-sm font-semibold text-accent hover:text-accent-hover">Back to top &uarr;</a>
      </nav>
    </>
  );
}
