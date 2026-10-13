'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
import { apiGet } from '@/lib/api';
import { cn, formatPrice, getImageUrl } from '@/lib/utils';

// ─── Types ────────────────────────────────────────────────────────────────────

interface CategoryChild {
  id: string;
  name: string;
  slug: string;
}

interface CategoryNode {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  color: string;
  children: CategoryChild[];
  _count: { courses: number };
}

interface PopularCourse {
  id: string;
  title: string;
  slug: string;
  level: string;
  duration: string;
  price: number;
  thumbnail: string | null;
}

const LEVEL_LABEL: Record<string, string> = {
  BEGINNER: 'Beginner',
  INTERMEDIATE: 'Intermediate',
  ADVANCED: 'Advanced',
};

// ─── Desktop panel ──────────────────────────────────────────────────────────────

interface MegaMenuPanelProps {
  categories: CategoryNode[];
  selectedSlug: string | null;
  onSelect: (slug: string) => void;
  onNavigate: () => void;
}

function MegaMenuPanel({ categories, selectedSlug, onSelect, onNavigate }: MegaMenuPanelProps) {
  const selected = categories.find((c) => c.slug === selectedSlug) ?? null;
  const [popularCourses, setPopularCourses] = useState<PopularCourse[]>([]);

  useEffect(() => {
    if (!selected) return;
    let active = true;
    apiGet<{ category: { courses: PopularCourse[] } }>(`/api/categories/${selected.slug}`)
      .then((res) => { if (active) setPopularCourses(res.data.category.courses.slice(0, 3)); })
      .catch(() => { if (active) setPopularCourses([]); });
    return () => { active = false; };
  }, [selected?.slug]);

  if (categories.length === 0) return null;

  return (
    <div
      className="fixed left-0 right-0 top-16 z-40 px-4 sm:px-7"
      style={{ animation: 'megaMenuIn 150ms ease-out' }}
    >
      <div className="max-w-[1224px] mx-auto bg-white rounded-b-[24px] border border-border border-t-0 shadow-[0_40px_80px_-30px_rgba(20,35,70,.35)] overflow-hidden grid grid-cols-[minmax(220px,280px)_minmax(0,1fr)_minmax(0,1fr)]">
        {/* Subjects */}
        <div className="bg-header p-3 flex flex-col gap-1">
          <div className="text-xs font-bold tracking-[.1em] text-subtle px-3 pt-1 pb-2.5">SUBJECTS</div>
          {categories.map((cat) => (
            <div
              key={cat.id}
              onMouseEnter={() => onSelect(cat.slug)}
              onClick={() => onSelect(cat.slug)}
              className={cn(
                'flex items-center gap-3 px-3 py-2.5 rounded-xl cursor-pointer text-[15px] font-semibold transition-colors',
                selected?.slug === cat.slug ? 'bg-white' : 'hover:bg-white/70',
              )}
            >
              <span className="w-7 h-7 rounded-lg shrink-0" style={{ background: cat.color }} />
              {cat.name}
              <ChevronRight className="h-3.5 w-3.5 ml-auto text-faint" />
            </div>
          ))}
        </div>

        {/* Selected category + sub-categories */}
        <div className="p-[26px_28px] border-r border-[#EEF2F8]">
          {selected && (
            <>
              <div className="text-[22px] font-extrabold tracking-[-0.02em]">{selected.name}</div>
              {selected.description && (
                <p className="mt-2 text-sm leading-relaxed text-muted">{selected.description}</p>
              )}
              <Link
                href={`/catalog?category=${selected.slug}`}
                onClick={onNavigate}
                className={cn(buttonVariants({ variant: 'outline' }), 'mt-3.5 bg-white')}
              >
                View all {selected.name}
              </Link>
              {selected.children.length > 0 && (
                <>
                  <div className="text-xs font-bold tracking-[.1em] text-subtle mt-6">SUB-CATEGORIES</div>
                  <div className="flex flex-col gap-1.5 mt-2.5">
                    {selected.children.map((sub) => (
                      <Link
                        key={sub.id}
                        href={`/catalog?category=${selected.slug}&subCategory=${sub.slug}`}
                        onClick={onNavigate}
                        className="px-3.5 py-2.5 rounded-[10px] border border-[#E6ECF4] text-sm hover:bg-off transition-colors"
                      >
                        {sub.name}
                      </Link>
                    ))}
                  </div>
                </>
              )}
            </>
          )}
        </div>

        {/* Popular courses */}
        <div className="p-[26px_28px]">
          {selected && (
            <>
              <div className="text-xs font-bold tracking-[.1em] text-subtle">
                POPULAR IN {selected.name.toUpperCase()}
              </div>
              <div className="flex flex-col gap-2.5 mt-3.5">
                {popularCourses.map((course) => (
                  <Link
                    key={course.id}
                    href={`/courses/${course.slug}`}
                    onClick={onNavigate}
                    className="flex items-center gap-3 p-2 rounded-[14px] hover:bg-header transition-colors"
                  >
                    <div className="relative w-16 h-12 rounded-[10px] overflow-hidden bg-tint shrink-0">
                      {getImageUrl(course.thumbnail) && (
                        <Image src={getImageUrl(course.thumbnail)!} alt="" fill sizes="64px" className="object-cover" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="font-bold text-sm truncate">{course.title}</div>
                      <div className="text-xs text-subtle mt-0.5">
                        {LEVEL_LABEL[course.level] ?? course.level} · {course.duration} · {formatPrice(course.price)}
                      </div>
                    </div>
                  </Link>
                ))}
                {popularCourses.length === 0 && (
                  <p className="text-sm text-faint">No published courses in this category yet.</p>
                )}
              </div>
              <Link
                href="/catalog"
                onClick={onNavigate}
                className="inline-block mt-3.5 font-bold text-sm px-2 hover:text-accent-hover transition-colors"
              >
                Browse all courses →
              </Link>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── MegaMenu (desktop trigger + panel) ─────────────────────────────────────────

export default function MegaMenu() {
  const [open, setOpen] = useState(false);
  const [categories, setCategories] = useState<CategoryNode[]>([]);
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const pathname = usePathname();

  useEffect(() => {
    apiGet<{ categories: CategoryNode[] }>('/api/categories')
      .then((res) => {
        setCategories(res.data.categories);
        setSelectedSlug((prev) => prev ?? res.data.categories[0]?.slug ?? null);
      })
      .catch(() => {});
  }, []);

  // Close on route change (state adjusted during render, not in an effect).
  const [menuPath, setMenuPath] = useState(pathname);
  if (menuPath !== pathname) {
    setMenuPath(pathname);
    setOpen(false);
  }

  // Close on Escape.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  // The trigger and the panel aren't DOM siblings within one bounding box
  // (the panel is `fixed` so it can span the full viewport width, not just
  // the trigger button's width) — a plain onMouseLeave on a wrapper would
  // fire the instant the cursor crosses from the button down to the panel.
  // Debounce the close instead: leaving either one schedules a close,
  // entering either one cancels it.
  const closeTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelClose = () => { if (closeTimeout.current) clearTimeout(closeTimeout.current); };
  const scheduleClose = () => {
    cancelClose();
    closeTimeout.current = setTimeout(() => setOpen(false), 150);
  };
  useEffect(() => () => cancelClose(), []);

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        onMouseEnter={cancelClose}
        onMouseLeave={scheduleClose}
        aria-expanded={open}
        className={cn(
          'hidden md:flex items-center gap-1.5 shrink-0 whitespace-nowrap rounded-xl px-3 py-2 text-[15px] font-bold text-ink hover:bg-white/60 transition-colors',
          open && 'bg-white/60',
        )}
      >
        Explore courses
        <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', open && 'rotate-180')} />
      </button>

      {open && (
        <div onMouseEnter={cancelClose} onMouseLeave={scheduleClose}>
          <MegaMenuPanel
            categories={categories}
            selectedSlug={selectedSlug}
            onSelect={setSelectedSlug}
            onNavigate={() => setOpen(false)}
          />
        </div>
      )}

      <style jsx>{`
        @keyframes megaMenuIn {
          from { opacity: 0; transform: translateY(-6px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @media (prefers-reduced-motion: reduce) {
          div :global(*) { animation: none !important; }
        }
      `}</style>
    </div>
  );
}

// ─── Mobile accordion (rendered inside the Navbar's Sheet) ─────────────────────

export function MegaMenuAccordion({ onNavigate }: { onNavigate: () => void }) {
  const [categories, setCategories] = useState<CategoryNode[]>([]);
  const [expandedSlug, setExpandedSlug] = useState<string | null>(null);
  const router = useRouter();

  useEffect(() => {
    apiGet<{ categories: CategoryNode[] }>('/api/categories')
      .then((res) => setCategories(res.data.categories))
      .catch(() => {});
  }, []);

  const go = (href: string) => { onNavigate(); router.push(href); };

  return (
    <div className="flex flex-col">
      <div className="text-xs font-bold tracking-[.1em] text-subtle py-2">EXPLORE COURSES</div>
      {categories.map((cat) => {
        const isExpanded = expandedSlug === cat.id;
        return (
          <div key={cat.id} className="border-b border-border last:border-0">
            <button
              type="button"
              onClick={() => setExpandedSlug(isExpanded ? null : cat.id)}
              className="flex items-center gap-3 w-full py-2.5 text-left"
            >
              <span className="w-6 h-6 rounded-md shrink-0" style={{ background: cat.color }} />
              <span className="flex-1 text-sm font-semibold text-ink">{cat.name}</span>
              <ChevronDown className={cn('h-4 w-4 text-faint transition-transform', isExpanded && 'rotate-180')} />
            </button>
            {isExpanded && (
              <div className="flex flex-col gap-1 pb-3 pl-9">
                <button
                  type="button"
                  onClick={() => go(`/catalog?category=${cat.slug}`)}
                  className="text-left py-1.5 text-sm font-semibold text-accent"
                >
                  View all {cat.name}
                </button>
                {cat.children.map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => go(`/catalog?category=${cat.slug}&subCategory=${sub.slug}`)}
                    className="text-left py-1.5 text-sm text-muted"
                  >
                    {sub.name}
                  </button>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
