import Image from 'next/image';
import { cn } from '@/lib/utils';
import { getImageUrl } from '@/lib/utils';

const TINTS = ['bg-tint-strong', 'bg-butter', 'bg-lavender', 'bg-mint'];

function tintFor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) & 0xffffffff;
  }
  return TINTS[Math.abs(hash) % TINTS.length];
}

interface AvatarProps {
  name: string;
  profileImage?: string | null;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  sm: 'size-8 text-xs',
  md: 'size-10 text-sm',
  lg: 'size-14 text-lg',
};

export default function Avatar({ name, profileImage, size = 'md', className }: AvatarProps) {
  const imageUrl = getImageUrl(profileImage);
  const initial = name.trim().charAt(0).toUpperCase() || '?';

  if (imageUrl) {
    return (
      <div className={cn('relative shrink-0 overflow-hidden rounded-full', SIZE_CLASSES[size], className)}>
        <Image src={imageUrl} alt={name} fill className="object-cover" sizes="56px" />
      </div>
    );
  }

  return (
    <div
      className={cn(
        'flex shrink-0 items-center justify-center rounded-full font-semibold text-ink select-none',
        tintFor(name),
        SIZE_CLASSES[size],
        className,
      )}
    >
      {initial}
    </div>
  );
}
