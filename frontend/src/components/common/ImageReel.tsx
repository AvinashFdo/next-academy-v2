'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import Image from 'next/image';
import { cn } from '@/lib/utils';

function subscribeReducedMotion(onChange: () => void) {
  const mql = window.matchMedia('(prefers-reduced-motion: reduce)');
  mql.addEventListener('change', onChange);
  return () => mql.removeEventListener('change', onChange);
}

function useReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReducedMotion,
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    () => false,
  );
}

interface ImageReelProps {
  images: string[];
  alt?: string;
  intervalMs?: number;
  className?: string;
  sizes?: string;
}

export default function ImageReel({ images, alt = '', intervalMs = 4000, className, sizes = '100vw' }: ImageReelProps) {
  const [active, setActive] = useState(0);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    if (reducedMotion || images.length <= 1) return;
    const id = setInterval(() => {
      setActive((i) => (i + 1) % images.length);
    }, intervalMs);
    return () => clearInterval(id);
  }, [reducedMotion, images.length, intervalMs]);

  if (images.length === 0) return null;

  if (reducedMotion) {
    return (
      <div className={cn('relative w-full h-full overflow-hidden', className)}>
        <Image src={images[0]} alt={alt} fill className="object-cover" sizes={sizes} priority />
      </div>
    );
  }

  return (
    <div className={cn('relative w-full h-full overflow-hidden', className)}>
      {images.map((src, i) => (
        <div
          key={src}
          className={cn(
            'absolute inset-0 transition-opacity duration-1000 ease-in-out',
            i === active && 'image-reel-kb',
          )}
          style={{ opacity: i === active ? 1 : 0 }}
        >
          <Image
            src={src}
            alt={alt}
            fill
            className="object-cover"
            sizes={sizes}
            priority={i === 0}
          />
        </div>
      ))}
    </div>
  );
}
