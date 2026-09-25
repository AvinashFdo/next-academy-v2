import Image from 'next/image';
import Link from 'next/link';
import { cn } from '@/lib/utils';

interface LogoProps {
  variant?: 'horizontal' | 'vertical';
  tone?: 'color' | 'white';
  href?: string;
  className?: string;
  onClick?: () => void;
}

const DIMENSIONS: Record<NonNullable<LogoProps['variant']>, { width: number; height: number; className: string }> = {
  horizontal: { width: 200, height: 44, className: 'h-10 w-auto' },
  vertical: { width: 160, height: 160, className: 'h-[120px] w-auto' },
};

export default function Logo({ variant = 'horizontal', tone = 'color', href = '/', className, onClick }: LogoProps) {
  const file = `/brand/altitude-${variant}${tone === 'white' ? '-white' : ''}.png`;
  const { width, height, className: sizeClass } = DIMENSIONS[variant];

  return (
    <Link href={href} onClick={onClick} className={cn('inline-flex items-center select-none', className)}>
      <Image
        src={file}
        alt="Altitude Learning Lab"
        width={width}
        height={height}
        priority
        className={sizeClass}
      />
    </Link>
  );
}
