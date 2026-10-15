import { cn } from '@/lib/utils';
import SafeImage from './SafeImage';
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

  const initials = (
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

  if (!imageUrl) return initials;

  // A missing, broken or unlisted image falls back to the initials, never an error.
  return (
    <div className={cn('relative shrink-0 overflow-hidden rounded-full', SIZE_CLASSES[size], className)}>
      <SafeImage src={imageUrl} alt={name} className="object-cover" sizes="56px" fallback={<InitialsFill initial={initial} name={name} />} />
    </div>
  );
}

// The initials shown inside the round frame when the picture cannot be shown.
function InitialsFill({ initial, name }: { initial: string; name: string }) {
  return (
    <div className={cn('absolute inset-0 flex items-center justify-center font-semibold text-ink select-none', tintFor(name))}>
      {initial}
    </div>
  );
}
