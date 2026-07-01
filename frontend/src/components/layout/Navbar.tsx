'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Menu, ChevronDown, Search, ShoppingCart } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuth } from '@/hooks/useAuth';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Sheet,
  SheetContent,
  SheetTrigger,
} from '@/components/ui/sheet';

const NAV_LINKS = [
  { label: 'Courses', href: '/catalog' },
  { label: 'About',   href: '/about' },
];

// ─── Mobile sheet search input ─────────────────────────────────────────────────

function SearchInput({
  value,
  onChange,
  onSubmit,
}: {
  value: string;
  onChange: (v: string) => void;
  onSubmit: (e: React.FormEvent) => void;
}) {
  return (
    <form onSubmit={onSubmit} className="flex">
      <div className="flex items-center w-full border border-[#E2E8F0] bg-white rounded-full px-4 py-2 gap-2 focus-within:border-[#2563EB] focus-within:ring-2 focus-within:ring-[#2563EB]/20 transition-all duration-150">
        <Search className="h-4 w-4 text-slate-400 shrink-0" />
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Search courses..."
          className="flex-1 text-sm bg-transparent outline-none focus:outline-none focus-visible:outline-none ring-0 text-[#0D0F1F] placeholder:text-slate-400 min-w-0"
        />
      </div>
    </form>
  );
}

// ─── Avatar dropdown ───────────────────────────────────────────────────────────

function AvatarMenu({
  name,
  email,
  role,
  onLogout,
  onNavigate,
}: {
  name: string;
  email: string;
  role: string;
  onLogout: () => void;
  onNavigate: (href: string) => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={cn(
          'flex items-center gap-1.5 rounded-full outline-none cursor-pointer',
          'ring-2 ring-transparent hover:ring-[#2563EB]/20 transition-all duration-150',
        )}
      >
        <div className="w-8 h-8 rounded-full bg-[#2563EB] text-white text-sm font-semibold flex items-center justify-center select-none">
          {name.charAt(0).toUpperCase()}
        </div>
        <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
      </DropdownMenuTrigger>

      <DropdownMenuContent side="bottom" align="end" sideOffset={8} className="w-48">
        <div className="px-3 py-2 border-b border-slate-100">
          <p className="text-xs font-semibold text-[#0D0F1F] truncate">{name}</p>
          <p className="text-xs text-slate-400 truncate">{email}</p>
        </div>

        {role === 'LEARNER' && (
          <>
            <DropdownMenuItem onClick={() => onNavigate('/learner/dashboard')}>
              Dashboard
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => onNavigate('/learner/dashboard')}>
              My Courses
            </DropdownMenuItem>
          </>
        )}
        {role === 'ADMIN' && (
          <DropdownMenuItem onClick={() => onNavigate('/admin/dashboard')}>
            Admin dashboard
          </DropdownMenuItem>
        )}
        {role === 'FINANCE' && (
          <DropdownMenuItem onClick={() => onNavigate('/finance/dashboard')}>
            Finance dashboard
          </DropdownMenuItem>
        )}

        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={onLogout} className="text-red-500 focus:text-red-500">
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// ─── Navbar ───────────────────────────────────────────────────────────────────

export default function Navbar() {
  const [scrolled, setScrolled]         = useState(false);
  const [mobileOpen, setMobileOpen]     = useState(false);
  const [mobileSearch, setMobileSearch] = useState('');

  const { user, isLoading, logout } = useAuth();
  const router = useRouter();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const showCart = !user || user.role === 'LEARNER';

  const handleMobileSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = mobileSearch.trim();
    if (q) {
      router.push(`/catalog?search=${encodeURIComponent(q)}`);
      setMobileSearch('');
      setMobileOpen(false);
    }
  };

  const navigate = (href: string) => router.push(href);

  return (
    <header
      className={cn(
        'fixed top-0 left-0 right-0 z-50 transition-all duration-200',
        scrolled
          ? 'bg-white/85 backdrop-blur-md border-b border-slate-200/80 shadow-sm'
          : 'bg-white border-b border-slate-100',
      )}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center gap-4">

        {/* ── Wordmark ── */}
        <Link href="/" className="shrink-0 flex items-center select-none">
          <span className="text-lg font-bold tracking-tight text-[#0D0F1F]">NEXT</span>
          <span className="ml-1.5 text-lg font-semibold tracking-tight text-[#2563EB]">Academy</span>
        </Link>

        {/* ── Desktop nav links ── */}
        <nav className="hidden md:flex items-center gap-6 shrink-0">
          {NAV_LINKS.map(({ label, href }) => (
            <Link
              key={href}
              href={href}
              className="text-sm font-medium text-slate-600 hover:text-[#0D0F1F] transition-colors duration-150"
            >
              {label}
            </Link>
          ))}
        </nav>

        {/* ── Desktop auth area ── */}
        <div className="hidden md:flex items-center gap-2 shrink-0 ml-auto">
          {!isLoading && (
            <>
              {showCart && (
                <Link
                  href="/catalog"
                  aria-label="Browse courses"
                  className="p-2 text-slate-600 hover:text-[#0D0F1F] transition-colors duration-150"
                >
                  <ShoppingCart className="h-5 w-5" />
                </Link>
              )}

              {user ? (
                <>
                  {user.role === 'LEARNER' && (
                    <Link
                      href="/learner/dashboard"
                      className="text-sm font-medium text-slate-700 hover:text-[#0D0F1F] transition-colors duration-150 px-1"
                    >
                      My Courses
                    </Link>
                  )}
                  {user.role === 'ADMIN' && (
                    <Link
                      href="/admin/dashboard"
                      className="text-sm font-medium text-slate-700 hover:text-[#0D0F1F] transition-colors duration-150 px-1"
                    >
                      Admin panel
                    </Link>
                  )}
                  {user.role === 'FINANCE' && (
                    <Link
                      href="/finance/dashboard"
                      className="text-sm font-medium text-slate-700 hover:text-[#0D0F1F] transition-colors duration-150 px-1"
                    >
                      Finance
                    </Link>
                  )}
                  <AvatarMenu
                    name={user.name}
                    email={user.email}
                    role={user.role}
                    onLogout={logout}
                    onNavigate={navigate}
                  />
                </>
              ) : (
                <>
                  <Link
                    href="/login"
                    className="text-sm font-medium text-slate-700 hover:text-[#0D0F1F] transition-colors duration-150 px-2"
                  >
                    Log in
                  </Link>
                  <Link
                    href="/register"
                    className="inline-flex items-center justify-center text-sm font-semibold bg-[#2563EB] text-white px-4 py-2 rounded-lg hover:bg-[#1D4ED8] transition-colors duration-150"
                  >
                    Sign up
                  </Link>
                </>
              )}
            </>
          )}
        </div>

        {/* ── Mobile hamburger ── */}
        <div className="md:hidden ml-auto">
          <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
            <SheetTrigger
              className="p-2 -mr-2 text-slate-600 hover:text-[#0D0F1F] transition-colors"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </SheetTrigger>

            <SheetContent side="left" className="p-0" showCloseButton={false}>
              <div className="flex flex-col h-full overflow-y-auto">

                {/* Sheet header */}
                <div className="flex items-center px-6 h-16 border-b border-slate-100 shrink-0">
                  <Link
                    href="/"
                    className="flex items-center select-none"
                    onClick={() => setMobileOpen(false)}
                  >
                    <span className="text-lg font-bold tracking-tight text-[#0D0F1F]">NEXT</span>
                    <span className="ml-1.5 text-lg font-semibold tracking-tight text-[#2563EB]">Academy</span>
                  </Link>
                </div>

                <div className="flex flex-col flex-1 px-6 py-6 gap-6">

                  {/* Sheet search */}
                  <SearchInput
                    value={mobileSearch}
                    onChange={setMobileSearch}
                    onSubmit={handleMobileSearch}
                  />

                  {/* Sheet nav links */}
                  <nav className="flex flex-col">
                    {NAV_LINKS.map(({ label, href }) => (
                      <Link
                        key={href}
                        href={href}
                        className="py-2.5 text-sm font-medium text-slate-600 hover:text-[#0D0F1F] transition-colors"
                        onClick={() => setMobileOpen(false)}
                      >
                        {label}
                      </Link>
                    ))}
                  </nav>

                  <div className="border-t border-slate-100" />

                  {/* Sheet auth */}
                  {!isLoading && (
                    user ? (
                      <div className="flex flex-col gap-0.5">
                        <div className="flex items-center gap-3 py-2 mb-2">
                          <div className="w-9 h-9 rounded-full bg-[#2563EB] text-white text-sm font-semibold flex items-center justify-center shrink-0">
                            {user.name.charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[#0D0F1F] truncate">{user.name}</p>
                            <p className="text-xs text-slate-400 truncate">{user.email}</p>
                          </div>
                        </div>

                        {user.role === 'LEARNER' && (
                          <>
                            <Link href="/learner/dashboard" className="py-2.5 text-sm font-medium text-slate-600 hover:text-[#0D0F1F] transition-colors" onClick={() => setMobileOpen(false)}>Dashboard</Link>
                            <Link href="/learner/dashboard" className="py-2.5 text-sm font-medium text-slate-600 hover:text-[#0D0F1F] transition-colors" onClick={() => setMobileOpen(false)}>My Courses</Link>
                            <Link href="/catalog" className="flex items-center gap-2 py-2.5 text-sm font-medium text-slate-600 hover:text-[#0D0F1F] transition-colors" onClick={() => setMobileOpen(false)}>
                              <ShoppingCart className="h-4 w-4 shrink-0" />
                              Courses
                            </Link>
                          </>
                        )}
                        {user.role === 'ADMIN' && (
                          <Link href="/admin/dashboard" className="py-2.5 text-sm font-medium text-slate-600 hover:text-[#0D0F1F] transition-colors" onClick={() => setMobileOpen(false)}>Admin dashboard</Link>
                        )}
                        {user.role === 'FINANCE' && (
                          <Link href="/finance/dashboard" className="py-2.5 text-sm font-medium text-slate-600 hover:text-[#0D0F1F] transition-colors" onClick={() => setMobileOpen(false)}>Finance dashboard</Link>
                        )}

                        <button
                          onClick={() => { logout(); setMobileOpen(false); }}
                          className="mt-2 py-2.5 text-sm font-medium text-red-500 hover:text-red-600 text-left transition-colors"
                        >
                          Sign out
                        </button>
                      </div>
                    ) : (
                      <div className="flex flex-col gap-3">
                        <Link href="/login" className="block text-center text-sm font-semibold border border-[#E2E8F0] text-[#0D0F1F] px-4 py-2.5 rounded-lg hover:bg-slate-50 transition-colors" onClick={() => setMobileOpen(false)}>
                          Log in
                        </Link>
                        <Link href="/register" className="block text-center text-sm font-semibold bg-[#2563EB] text-white px-4 py-2.5 rounded-lg hover:bg-[#1D4ED8] transition-colors" onClick={() => setMobileOpen(false)}>
                          Sign up
                        </Link>
                      </div>
                    )
                  )}
                </div>
              </div>
            </SheetContent>
          </Sheet>
        </div>

      </div>
    </header>
  );
}
