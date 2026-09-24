'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Menu, ChevronDown, Search, ShoppingCart } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuth } from '@/hooks/useAuth';
import Logo from '@/components/common/Logo';
import Avatar from '@/components/common/Avatar';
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

// ─── Search input (shared between desktop bar and mobile sheet) ───────────────

function SearchInput({
  value,
  onChange,
  onSubmit,
  className,
}: {
  value: string;
  onChange: (v: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  className?: string;
}) {
  return (
    <form onSubmit={onSubmit} className={cn('flex', className)}>
      <div className="flex items-center w-full bg-white border border-border rounded-xl px-3 py-2.5 gap-2.5 focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/20 transition-all duration-150">
        <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-ink text-white">
          <Search className="h-3 w-3" />
        </span>
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Search courses, skills and certificates"
          className="flex-1 text-sm bg-transparent outline-none focus:outline-none focus-visible:outline-none ring-0 text-ink placeholder:text-faint min-w-0"
        />
      </div>
    </form>
  );
}

// ─── Avatar dropdown ───────────────────────────────────────────────────────────

function AvatarMenu({
  name,
  email,
  profileImage,
  role,
  onLogout,
  onNavigate,
}: {
  name: string;
  email: string;
  profileImage?: string;
  role: string;
  onLogout: () => void;
  onNavigate: (href: string) => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={cn(
          'flex items-center gap-1.5 rounded-full outline-none cursor-pointer',
          'ring-2 ring-transparent hover:ring-accent/20 transition-all duration-150',
        )}
      >
        <Avatar name={name} profileImage={profileImage} size="sm" />
        <ChevronDown className="h-3.5 w-3.5 text-faint" />
      </DropdownMenuTrigger>

      <DropdownMenuContent side="bottom" align="end" sideOffset={8} className="w-52">
        <div className="px-3 py-2 border-b border-border">
          <p className="text-xs font-semibold text-ink truncate">{name}</p>
          <p className="text-xs text-faint truncate">{email}</p>
        </div>

        {role === 'LEARNER' && (
          <>
            <DropdownMenuItem onClick={() => onNavigate('/learner/dashboard')}>
              My dashboard
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => onNavigate('/learner/certificates')}>
              My certificates
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => onNavigate('/learner/profile')}>
              Profile &amp; settings
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => onNavigate('/learner/transactions')}>
              Purchase history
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
        <DropdownMenuItem onClick={onLogout} className="text-danger focus:text-danger">
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// ─── Navbar ───────────────────────────────────────────────────────────────────

export default function Navbar() {
  const [mobileOpen, setMobileOpen]     = useState(false);
  const [mobileSearch, setMobileSearch] = useState('');

  const { user, isLoading, logout } = useAuth();
  const router = useRouter();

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
    <header className="fixed top-0 left-0 right-0 z-50 bg-header border-b border-border">
      <div className="max-w-[1280px] mx-auto px-4 sm:px-7 h-16 flex items-center gap-4">

        {/* ── Wordmark ── */}
        <Logo variant="horizontal" className="shrink-0" />

        {/* ── Explore courses (mega menu arrives in a later phase) ── */}
        <button
          type="button"
          className="hidden md:flex items-center gap-1.5 shrink-0 whitespace-nowrap rounded-xl px-3 py-2 text-[15px] font-semibold text-ink hover:bg-white/60 transition-colors"
        >
          Explore courses
          <ChevronDown className="h-3.5 w-3.5" />
        </button>

        {/* ── Desktop search ── */}
        <div className="hidden md:flex flex-1 min-w-0">
          <SearchInput
            value={mobileSearch}
            onChange={setMobileSearch}
            onSubmit={handleMobileSearch}
          />
        </div>

        {/* ── Desktop auth area ── */}
        <div className="hidden md:flex items-center gap-3 shrink-0">
          {!isLoading && (
            <>
              {showCart && (
                <Link
                  href="/catalog"
                  aria-label="Browse courses"
                  className="flex size-10 items-center justify-center rounded-xl border border-border-strong bg-white text-ink hover:border-accent transition-colors duration-150"
                >
                  <ShoppingCart className="h-4 w-4" />
                </Link>
              )}

              {user ? (
                <>
                  {user.role === 'LEARNER' && (
                    <Link
                      href="/learner/dashboard"
                      className="text-sm font-semibold text-ink hover:text-accent transition-colors duration-150 px-1"
                    >
                      My learning
                    </Link>
                  )}
                  {user.role === 'ADMIN' && (
                    <Link
                      href="/admin/dashboard"
                      className="text-sm font-semibold text-ink hover:text-accent transition-colors duration-150 px-1"
                    >
                      Admin panel
                    </Link>
                  )}
                  {user.role === 'FINANCE' && (
                    <Link
                      href="/finance/dashboard"
                      className="text-sm font-semibold text-ink hover:text-accent transition-colors duration-150 px-1"
                    >
                      Finance
                    </Link>
                  )}
                  <AvatarMenu
                    name={user.name}
                    email={user.email}
                    profileImage={user.profileImage}
                    role={user.role}
                    onLogout={logout}
                    onNavigate={navigate}
                  />
                </>
              ) : (
                <>
                  <Link
                    href="/login"
                    className="text-sm font-semibold text-ink hover:text-accent transition-colors duration-150 px-2"
                  >
                    Log in ↗
                  </Link>
                  <Link
                    href="/register"
                    className="inline-flex items-center justify-center text-sm font-bold bg-ink text-white px-5 py-2.5 rounded-xl hover:bg-ink-soft transition-colors duration-150"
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
              className="p-2 -mr-2 text-ink hover:text-accent transition-colors"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </SheetTrigger>

            <SheetContent side="left" className="p-0" showCloseButton={false}>
              <div className="flex flex-col h-full overflow-y-auto">

                {/* Sheet header */}
                <div className="flex items-center px-6 h-16 border-b border-border shrink-0">
                  <Logo variant="horizontal" href="/" />
                </div>

                <div className="flex flex-col flex-1 px-6 py-6 gap-6">

                  {/* Sheet search */}
                  <SearchInput
                    value={mobileSearch}
                    onChange={setMobileSearch}
                    onSubmit={handleMobileSearch}
                  />

                  {/* Sheet nav */}
                  <nav className="flex flex-col">
                    <Link
                      href="/catalog"
                      className="py-2.5 text-sm font-semibold text-ink hover:text-accent transition-colors"
                      onClick={() => setMobileOpen(false)}
                    >
                      Explore courses
                    </Link>
                  </nav>

                  <div className="border-t border-border" />

                  {/* Sheet auth */}
                  {!isLoading && (
                    user ? (
                      <div className="flex flex-col gap-0.5">
                        <div className="flex items-center gap-3 py-2 mb-2">
                          <Avatar name={user.name} profileImage={user.profileImage} size="md" />
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-ink truncate">{user.name}</p>
                            <p className="text-xs text-faint truncate">{user.email}</p>
                          </div>
                        </div>

                        {user.role === 'LEARNER' && (
                          <>
                            <Link href="/learner/dashboard" className="py-2.5 text-sm font-semibold text-ink hover:text-accent transition-colors" onClick={() => setMobileOpen(false)}>My dashboard</Link>
                            <Link href="/learner/certificates" className="py-2.5 text-sm font-semibold text-ink hover:text-accent transition-colors" onClick={() => setMobileOpen(false)}>My certificates</Link>
                            <Link href="/learner/profile" className="py-2.5 text-sm font-semibold text-ink hover:text-accent transition-colors" onClick={() => setMobileOpen(false)}>Profile &amp; settings</Link>
                            <Link href="/learner/transactions" className="py-2.5 text-sm font-semibold text-ink hover:text-accent transition-colors" onClick={() => setMobileOpen(false)}>Purchase history</Link>
                            <Link href="/catalog" className="flex items-center gap-2 py-2.5 text-sm font-semibold text-ink hover:text-accent transition-colors" onClick={() => setMobileOpen(false)}>
                              <ShoppingCart className="h-4 w-4 shrink-0" />
                              Courses
                            </Link>
                          </>
                        )}
                        {user.role === 'ADMIN' && (
                          <Link href="/admin/dashboard" className="py-2.5 text-sm font-semibold text-ink hover:text-accent transition-colors" onClick={() => setMobileOpen(false)}>Admin dashboard</Link>
                        )}
                        {user.role === 'FINANCE' && (
                          <Link href="/finance/dashboard" className="py-2.5 text-sm font-semibold text-ink hover:text-accent transition-colors" onClick={() => setMobileOpen(false)}>Finance dashboard</Link>
                        )}

                        <button
                          onClick={() => { logout(); setMobileOpen(false); }}
                          className="mt-2 py-2.5 text-sm font-semibold text-danger hover:opacity-80 text-left transition-opacity"
                        >
                          Sign out
                        </button>
                      </div>
                    ) : (
                      <div className="flex flex-col gap-3">
                        <Link href="/login" className="block text-center text-sm font-bold border-[1.5px] border-border-strong text-ink px-4 py-2.5 rounded-xl hover:bg-off transition-colors" onClick={() => setMobileOpen(false)}>
                          Log in
                        </Link>
                        <Link href="/register" className="block text-center text-sm font-bold bg-ink text-white px-4 py-2.5 rounded-xl hover:bg-ink-soft transition-colors" onClick={() => setMobileOpen(false)}>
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
