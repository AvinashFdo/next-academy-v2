'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  BookOpen,
  Users,
  UserCog,
  Award,
  Menu,
  LogOut,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuth } from '@/hooks/useAuth';
import type { StoredUser } from '@/lib/auth';
import { Sheet, SheetContent, SheetTrigger } from '@/components/ui/sheet';

type LucideComponent = React.ComponentType<{ className?: string }>;

const NAV_SECTIONS: { label: string; items: { label: string; href: string; icon: LucideComponent }[] }[] = [
  {
    label: 'Overview',
    items: [{ label: 'Dashboard', href: '/admin/dashboard', icon: LayoutDashboard }],
  },
  {
    label: 'Content',
    items: [
      { label: 'Courses', href: '/admin/courses', icon: BookOpen },
      { label: 'Enrollments', href: '/admin/enrollments', icon: Users },
    ],
  },
  {
    label: 'People',
    items: [{ label: 'Users', href: '/admin/users', icon: UserCog }],
  },
  {
    label: 'Credentials',
    items: [{ label: 'Certificates', href: '/admin/certificates', icon: Award }],
  },
];

function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();

  return (
    <nav className="flex-1 overflow-y-auto py-4 px-2 space-y-6">
      {NAV_SECTIONS.map((section) => (
        <div key={section.label}>
          <p className="px-3 mb-1.5 text-[10px] font-semibold uppercase tracking-widest text-slate-600">
            {section.label}
          </p>
          <div className="space-y-0.5">
            {section.items.map(({ label, href, icon: Icon }) => {
              const active = pathname === href || pathname.startsWith(href + '/');
              return (
                <div key={href} className="relative">
                  {active && (
                    <div className="absolute left-0 top-2 bottom-2 w-[2px] bg-brand-blue rounded-full" />
                  )}
                  <Link
                    href={href}
                    onClick={onNavigate}
                    className={cn(
                      'flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors duration-150',
                      active
                        ? 'bg-brand-blue/10 text-brand-blue'
                        : 'text-slate-400 hover:text-white hover:bg-white/5',
                    )}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    {label}
                  </Link>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );
}

function SidebarFooter({ user, onLogout }: { user: StoredUser; onLogout: () => void }) {
  return (
    <div className="px-4 py-4 border-t border-white/10 shrink-0">
      <div className="flex items-center gap-3 mb-3">
        <div className="w-8 h-8 rounded-full bg-brand-blue flex items-center justify-center text-white text-sm font-bold shrink-0">
          {user.name.charAt(0).toUpperCase()}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-white truncate leading-tight">{user.name}</p>
          <p className="text-xs text-slate-500 leading-tight">Administrator</p>
        </div>
      </div>
      <button
        onClick={onLogout}
        className="flex items-center gap-2 text-xs text-slate-500 hover:text-slate-300 transition-colors duration-150"
      >
        <LogOut className="h-3.5 w-3.5" />
        Sign out
      </button>
    </div>
  );
}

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
    <div className="flex flex-col h-full bg-brand-navy">
      <div className="px-4 py-5 shrink-0">
        <Link href="/admin/dashboard" className="flex items-center select-none" onClick={onNavigate}>
          <span className="text-lg font-bold tracking-tight text-white">NEXT</span>
          <span className="ml-1.5 text-lg font-semibold tracking-tight text-brand-blue">Academy</span>
        </Link>
      </div>
      <div className="h-px bg-white/10 mx-4 shrink-0" />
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
      <aside className="hidden lg:flex flex-col fixed left-0 top-0 h-screen w-60 bg-brand-navy z-30 overflow-hidden">
        <SidebarInner user={user} onLogout={logout} />
      </aside>

      {/* Mobile top bar */}
      <div className="lg:hidden fixed top-0 left-0 right-0 z-40 h-14 bg-white border-b border-slate-100 flex items-center gap-3 px-4">
        <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
          <SheetTrigger
            className="p-1.5 -ml-1.5 text-slate-600 hover:text-brand-navy rounded-md transition-colors"
            aria-label="Open navigation"
          >
            <Menu className="h-5 w-5" />
          </SheetTrigger>
          <SheetContent side="left" showCloseButton={false} className="w-60 p-0 bg-brand-navy border-r-0">
            <SidebarInner
              user={user}
              onNavigate={() => setMobileOpen(false)}
              onLogout={() => { logout(); setMobileOpen(false); }}
            />
          </SheetContent>
        </Sheet>
        <Link href="/admin/dashboard" className="flex items-center select-none">
          <span className="text-base font-bold tracking-tight text-brand-navy">NEXT</span>
          <span className="ml-1.5 text-base font-semibold tracking-tight text-brand-blue">Academy</span>
        </Link>
      </div>
    </>
  );
}
