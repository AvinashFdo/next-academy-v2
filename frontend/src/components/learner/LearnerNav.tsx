'use client';

import Link from 'next/link';
import { useAuth } from '@/hooks/useAuth';
import Logo from '@/components/common/Logo';
import Avatar from '@/components/common/Avatar';

interface LearnerNavProps {
  backLabel?: string;
  backHref?: string;
  centerContent?: React.ReactNode;
}

export default function LearnerNav({
  backLabel = 'My dashboard',
  backHref = '/learner/dashboard',
  centerContent,
}: LearnerNavProps) {
  const { user } = useAuth();

  return (
    <header className="sticky top-0 z-50 bg-white border-b border-border">
      <div className="px-6 py-2.5 flex items-center gap-[18px] flex-wrap">
        <Logo variant="horizontal" className="h-[38px]" />
        <span className="w-px h-[22px] bg-border shrink-0" />
        <Link
          href={backHref}
          className="text-sm font-semibold text-subtle hover:text-ink transition-colors whitespace-nowrap py-2"
        >
          ‹ {backLabel}
        </Link>

        {centerContent && (
          <div className="flex-[1_1_260px] flex items-center justify-center gap-3.5 min-w-0">
            {centerContent}
          </div>
        )}

        <Avatar
          name={user?.name ?? ''}
          profileImage={user?.profileImage}
          size="sm"
          className="ml-auto"
        />
      </div>
    </header>
  );
}
