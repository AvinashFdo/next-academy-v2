'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Menu, X, ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuth } from '@/hooks/useAuth';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

const NAV_LINKS = [
  { label: 'Courses', href: '/catalog' },
  { label: 'About', href: '/about' },
];

export default function Navbar() {
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const { user, isLoading, logout } = useAuth();
  const router = useRouter();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const dashboardHref =
    user?.role === 'ADMIN'
      ? '/admin/dashboard'
      : user?.role === 'FINANCE'
        ? '/finance/dashboard'
        : '/learner/dashboard';

  return (
    <header
      className={cn(
        'fixed top-0 left-0 right-0 z-50 transition-all duration-200',
        scrolled
          ? 'bg-white/85 backdrop-blur-md border-b border-slate-200/80 shadow-sm'
          : 'bg-white border-b border-slate-100',
      )}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
        {/* Wordmark */}
        <Link href="/" className="flex items-center select-none">
          <span className="text-lg font-bold tracking-tight text-brand-navy">NEXT</span>
          <span className="ml-1.5 text-lg font-semibold tracking-tight text-brand-blue">Academy</span>
        </Link>

        {/* Center nav - desktop */}
        <nav className="hidden md:flex items-center gap-8">
          {NAV_LINKS.map(({ label, href }) => (
            <Link
              key={href}
              href={href}
              className="text-sm font-medium text-slate-500 hover:text-brand-navy transition-colors duration-150"
            >
              {label}
            </Link>
          ))}
        </nav>

        {/* Right actions - desktop */}
        <div className="hidden md:flex items-center gap-3">
          {!isLoading && (
            user ? (
              <DropdownMenu>
                <DropdownMenuTrigger
                  className={cn(
                    'flex items-center gap-1.5 rounded-full outline-none cursor-pointer',
                    'ring-2 ring-transparent hover:ring-brand-blue/20 transition-all duration-150',
                  )}
                >
                  <div className="w-8 h-8 rounded-full bg-brand-blue text-white text-sm font-semibold flex items-center justify-center select-none">
                    {user.name.charAt(0).toUpperCase()}
                  </div>
                  <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                </DropdownMenuTrigger>
                <DropdownMenuContent side="bottom" align="end" sideOffset={8} className="w-44">
                  <div className="px-3 py-2 border-b border-slate-100">
                    <p className="text-xs font-semibold text-brand-navy truncate">{user.name}</p>
                    <p className="text-xs text-slate-400 truncate">{user.email}</p>
                  </div>
                  <DropdownMenuItem onClick={() => router.push(dashboardHref)}>
                    Dashboard
                  </DropdownMenuItem>
                  {user.role === 'LEARNER' && (
                    <DropdownMenuItem onClick={() => router.push('/learner/courses')}>
                      My Courses
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={logout} className="text-red-500 focus:text-red-500">
                    Sign out
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : (
              <>
                <Link
                  href="/login"
                  className="text-sm font-medium text-slate-600 hover:text-brand-navy transition-colors duration-150"
                >
                  Sign in
                </Link>
                <Link
                  href="/register"
                  className="inline-flex items-center justify-center text-sm font-semibold bg-brand-blue text-white px-4 py-2 rounded-lg hover:bg-brand-blue-vivid transition-colors duration-150"
                >
                  Get started
                </Link>
              </>
            )
          )}
        </div>

        {/* Mobile hamburger */}
        <button
          className="md:hidden p-2 -mr-2 text-slate-600 hover:text-brand-navy transition-colors"
          onClick={() => setMobileOpen((v) => !v)}
          aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {/* Mobile menu */}
      {mobileOpen && (
        <div className="md:hidden border-t border-slate-100 bg-white px-4 py-3 space-y-0.5">
          {NAV_LINKS.map(({ label, href }) => (
            <Link
              key={href}
              href={href}
              className="block py-2.5 text-sm font-medium text-slate-600 hover:text-brand-navy transition-colors"
              onClick={() => setMobileOpen(false)}
            >
              {label}
            </Link>
          ))}
          <div className="pt-3 mt-2 border-t border-slate-100 space-y-2">
            {!isLoading && (
              user ? (
                <>
                  <div className="py-2">
                    <p className="text-xs font-semibold text-brand-navy">{user.name}</p>
                    <p className="text-xs text-slate-400">{user.email}</p>
                  </div>
                  <Link
                    href={dashboardHref}
                    className="block py-2.5 text-sm font-medium text-slate-600 hover:text-brand-navy transition-colors"
                    onClick={() => setMobileOpen(false)}
                  >
                    Dashboard
                  </Link>
                  {user.role === 'LEARNER' && (
                    <Link
                      href="/learner/courses"
                      className="block py-2.5 text-sm font-medium text-slate-600 hover:text-brand-navy transition-colors"
                      onClick={() => setMobileOpen(false)}
                    >
                      My Courses
                    </Link>
                  )}
                  <button
                    onClick={() => { logout(); setMobileOpen(false); }}
                    className="w-full text-left py-2.5 text-sm font-medium text-red-500 hover:text-red-600 transition-colors"
                  >
                    Sign out
                  </button>
                </>
              ) : (
                <>
                  <Link
                    href="/login"
                    className="block py-2.5 text-sm font-medium text-slate-600 hover:text-brand-navy transition-colors"
                    onClick={() => setMobileOpen(false)}
                  >
                    Sign in
                  </Link>
                  <Link
                    href="/register"
                    className="block text-center text-sm font-semibold bg-brand-blue text-white px-4 py-2.5 rounded-lg hover:bg-brand-blue-vivid transition-colors"
                    onClick={() => setMobileOpen(false)}
                  >
                    Get started
                  </Link>
                </>
              )
            )}
          </div>
        </div>
      )}
    </header>
  );
}
