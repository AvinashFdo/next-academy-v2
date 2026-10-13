'use client';

import { usePathname } from 'next/navigation';
import { Search, Bell } from 'lucide-react';

const SECTION_LABELS: Record<string, string> = {
  dashboard: 'Dashboard',
  courses: 'Courses',
  categories: 'Categories',
  instructors: 'Instructors',
  reviews: 'Reviews',
  enrollments: 'Enrolments',
  users: 'Users',
  certificates: 'Certificates',
};

function useBreadcrumb(): string {
  const pathname = usePathname();
  const segments = pathname.split('/').filter(Boolean); // ["admin", "courses", ...]
  if (segments[0] === 'finance') {
    return `Finance / ${segments[1] === 'transactions' ? 'Transactions' : 'Overview'}`;
  }
  const section = segments[1];
  const label = SECTION_LABELS[section] ?? 'Admin';
  return `Content / ${label}`;
}

export default function AdminTopBar() {
  const crumb = useBreadcrumb();

  return (
    <div className="sticky top-0 z-20 bg-off/90 backdrop-blur-sm border-b border-border">
      <div className="px-5 lg:px-7 py-3 flex items-center gap-4 flex-wrap">
        <span className="text-[13px] font-semibold text-subtle whitespace-nowrap">{crumb}</span>
        <div className="flex-1" />
        <div className="hidden sm:flex items-center gap-2 flex-[0_1_320px] min-w-0 bg-white border border-border rounded-xl px-3 py-2">
          <Search className="h-4 w-4 text-faint shrink-0" />
          <span className="text-sm text-faint truncate">Search courses, learners, transactions…</span>
          <span className="ml-auto text-[11px] text-faint border border-border rounded px-1.5 py-0.5 shrink-0">⌘K</span>
        </div>
        <button
          type="button"
          aria-label="Notifications"
          className="relative flex size-[38px] shrink-0 items-center justify-center rounded-xl bg-white border border-border text-ink hover:border-accent transition-colors"
        >
          <Bell className="h-4 w-4" />
          <span className="absolute top-2 right-2.5 size-[7px] rounded-full bg-accent" />
        </button>
      </div>
    </div>
  );
}
