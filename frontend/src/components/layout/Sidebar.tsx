'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  BookOpen,
  Tag,
  GraduationCap,
  Star,
  ClipboardList,
  UserCog,
  Award,
  Wallet,
  ArrowLeftRight,
  Menu,
  LogOut,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuth } from '@/hooks/useAuth';
import { apiGet } from '@/lib/api';
import type { StoredUser } from '@/lib/auth';
import Logo from '@/components/common/Logo';
import Avatar from '@/components/common/Avatar';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetTrigger } from '@/components/ui/sheet';

type LucideComponent = React.ComponentType<{ className?: string }>;

interface NavItem {
  label: string;
  href: string;
  icon: LucideComponent;
  countKey?: 'pendingReviews';
}

const NAV_SECTIONS: { label: string; items: NavItem[] }[] = [
  {
    label: 'Overview',
    items: [{ label: 'Dashboard', href: '/admin/dashboard', icon: LayoutDashboard }],
  },
  {
    label: 'Content',
    items: [
      { label: 'Courses', href: '/admin/courses', icon: BookOpen },
      { label: 'Categories', href: '/admin/categories', icon: Tag },
      { label: 'Instructors', href: '/admin/instructors', icon: GraduationCap },
      { label: 'Reviews', href: '/admin/reviews', icon: Star, countKey: 'pendingReviews' },
    ],
  },
  {
    label: 'Learners',
    items: [
      { label: 'Enrolments', href: '/admin/enrollments', icon: ClipboardList },
      { label: 'Users', href: '/admin/users', icon: UserCog },
    ],
  },
  {
    label: 'Credentials',
    items: [{ label: 'Certificates', href: '/admin/certificates', icon: Award }],
  },
  {
    label: 'Finance',
    items: [
      { label: 'Finance', href: '/finance/dashboard', icon: Wallet },
      { label: 'Transactions', href: '/finance/transactions', icon: ArrowLeftRight },
    ],
  },
];

function useNavCounts(enabled: boolean) {
  const [pendingReviews, setPendingReviews] = useState<number | null>(null);

  useEffect(() => {
    // Finance users can't read the reviews endpoint (ADMIN only).
    if (!enabled) return;
    let active = true;
    const load = () =>
      apiGet<{ summary: { pending: number } }>('/api/reviews/admin?limit=1')
        .then((res) => { if (active) setPendingReviews(res.data.summary.pending); })
        .catch(() => { if (active) setPendingReviews(null); });
    load();
    // The reviews page fires this after approving or hiding a review.
    window.addEventListener('reviews:changed', load);
    return () => {
      active = false;
      window.removeEventListener('reviews:changed', load);
    };
  }, [enabled]);

  return { pendingReviews };
}

function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const { user } = useAuth();
  const isFinanceOnly = user?.role === 'FINANCE';
  const { pendingReviews } = useNavCounts(!!user && !isFinanceOnly);
  const counts = { pendingReviews };
  // Finance users only get the Finance section; admins see everything.
  const sections = isFinanceOnly ? NAV_SECTIONS.filter((s) => s.label === 'Finance') : NAV_SECTIONS;

  return (
    <nav className="flex-1 overflow-y-auto py-1.5 px-3 flex flex-col gap-4">
      {sections.map((section) => (
        <div key={section.label}>
          <p className="px-2.5 pb-1.5 text-[11px] font-bold uppercase tracking-[.1em] text-faint">
            {section.label}
          </p>
          <div className="flex flex-col gap-0.5">
            {section.items.map(({ label, href, icon: Icon, countKey }) => {
              const active = pathname === href || pathname.startsWith(href + '/');
              const count = countKey ? counts[countKey] : null;
              return (
                <Link
                  key={href}
                  href={href}
                  onClick={onNavigate}
                  className={cn(
                    'flex items-center gap-2.5 px-2.5 py-2.5 rounded-xl text-sm font-semibold transition-colors',
                    active
                      ? 'bg-white text-ink ring-1 ring-border shadow-sm'
                      : 'text-subtle hover:bg-white/60 hover:text-ink',
                  )}
                >
                  <span
                    className={cn(
                      'flex size-[26px] shrink-0 items-center justify-center rounded-lg',
                      active ? 'bg-tint text-accent' : 'bg-transparent text-faint',
                    )}
                  >
                    <Icon className="h-3.5 w-3.5" />
                  </span>
                  {label}
                  {!!count && (
                    <span className="ml-auto rounded-full bg-accent px-2 py-0.5 text-[11px] font-bold text-white">
                      {count}
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );
}

function SidebarFooter({ user, onLogout }: { user: StoredUser; onLogout: () => void }) {
  const roleLabel = user.role === 'ADMIN' ? 'Administrator' : user.role === 'FINANCE' ? 'Finance' : 'Learner';

  return (
    <div className="m-3 flex items-center gap-2.5 rounded-2xl border border-border bg-white p-3 shrink-0">
      <Avatar name={user.name} profileImage={user.profileImage} size="sm" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold text-ink truncate leading-tight">{user.name}</p>
        <p className="text-xs text-subtle leading-tight">{roleLabel}</p>
      </div>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        onClick={onLogout}
        aria-label="Sign out"
        className="text-subtle hover:text-ink"
      >
        <LogOut className="h-4 w-4" />
      </Button>
    </div>
  );
}

const homeFor = (user: StoredUser | null) => (user?.role === 'FINANCE' ? '/finance/dashboard' : '/admin/dashboard');

function SidebarInner({
  user,
  onNavigate,
  onLogout,
}: {
  user: StoredUser | null;
  onNavigate?: () => void;
  onLogout: () => void;
}) {
  return (
    <div className="flex flex-col h-full bg-header">
      <div className="px-5 pt-5 pb-4 shrink-0">
        <Logo variant="horizontal" href={homeFor(user)} onClick={onNavigate} />
      </div>
      <SidebarNav onNavigate={onNavigate} />
      {user && <SidebarFooter user={user} onLogout={onLogout} />}
    </div>
  );
}

export default function Sidebar() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { user, logout } = useAuth();

  return (
    <>
      {/* Fixed desktop sidebar */}
      <aside className="hidden lg:flex flex-col fixed left-0 top-0 h-screen w-[248px] border-r border-border z-30 overflow-hidden">
        <SidebarInner user={user} onLogout={logout} />
      </aside>

      {/* Mobile top bar */}
      <div className="lg:hidden fixed top-0 left-0 right-0 z-40 h-14 bg-white border-b border-border flex items-center gap-3 px-4">
        <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
          <SheetTrigger
            className="box-border inline-flex size-8 -ml-1.5 items-center justify-center text-subtle hover:text-ink rounded-control-sm transition-colors"
            aria-label="Open navigation"
          >
            <Menu className="h-5 w-5" />
          </SheetTrigger>
          <SheetContent side="left" showCloseButton={false} className="w-[248px] p-0 border-r-0">
            <SidebarInner
              user={user}
              onNavigate={() => setMobileOpen(false)}
              onLogout={() => { logout(); setMobileOpen(false); }}
            />
          </SheetContent>
        </Sheet>
        <Logo variant="horizontal" href={homeFor(user)} className="h-8" />
      </div>
    </>
  );
}
