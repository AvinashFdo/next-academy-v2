'use client';

import { usePathname } from 'next/navigation';
import CommandPalette from '@/components/admin/CommandPalette';
import NotificationBell from '@/components/admin/NotificationBell';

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
        <CommandPalette />
        <NotificationBell />
      </div>
    </div>
  );
}
