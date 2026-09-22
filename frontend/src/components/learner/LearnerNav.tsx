'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronDown, ChevronLeft } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

interface LearnerNavProps {
  backLabel?: string;
  backHref?: string;
  centerContent?: React.ReactNode;
}

export default function LearnerNav({
  backLabel,
  backHref,
  centerContent,
}: LearnerNavProps) {
  const { user, logout } = useAuth();
  const router = useRouter();

  return (
    <div className="sticky top-0 z-50 bg-white border-b
      border-[#E2E8F0] shadow-sm">
      <div className="max-w-screen-xl mx-auto px-6 h-14 flex
        items-center justify-between gap-4">

        {/* Left: wordmark + optional back link */}
        <div className="flex items-center gap-4 shrink-0">
          <Link href="/" className="flex items-center gap-1">
            <span className="font-bold text-[#0D0F1F] text-lg">
              NEXT
            </span>
            <span className="font-semibold text-[#2563EB] text-lg">
              Academy
            </span>
          </Link>

          {backLabel && backHref && (
            <>
              <span className="text-slate-200 select-none">|</span>
              <Link
                href={backHref}
                className="flex items-center gap-1 text-sm
                  text-slate-500 hover:text-[#0D0F1F] transition-colors"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                {backLabel}
              </Link>
            </>
          )}
        </div>

        {/* Center: optional slot (course title + progress etc) */}
        {centerContent && (
          <div className="flex-1 flex justify-center min-w-0">
            {centerContent}
          </div>
        )}

        {/* Right: avatar dropdown */}
        <div className="shrink-0">
          <DropdownMenu>
            <DropdownMenuTrigger className="flex items-center
              gap-2 focus:outline-none">
              <div className="h-8 w-8 rounded-full bg-[#2563EB]
                flex items-center justify-center text-white
                text-sm font-semibold">
                {user?.name?.charAt(0).toUpperCase()}
              </div>
              <ChevronDown className="h-4 w-4 text-slate-400" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <div className="px-3 py-2 border-b border-[#E2E8F0]">
                <p className="text-sm font-semibold text-[#0D0F1F]">
                  {user?.name}
                </p>
                <p className="text-xs text-slate-400 truncate">
                  {user?.email}
                </p>
              </div>
              <DropdownMenuItem
                onClick={() => router.push('/learner/dashboard')}
                className="cursor-pointer mt-1"
              >
                My Dashboard
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => router.push('/catalog')}
                className="cursor-pointer"
              >
                Browse courses
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={logout}
                className="cursor-pointer text-red-600
                  focus:text-red-600"
              >
                Sign out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

      </div>
    </div>
  );
}
