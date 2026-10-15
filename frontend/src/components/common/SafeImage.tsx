'use client';

import { useState, type ReactNode } from 'react';
import Image, { type ImageProps } from 'next/image';
import { isOptimizableImage } from '@/lib/imageHosts';

interface SafeImageProps extends Omit<ImageProps, 'src' | 'fill' | 'onError'> {
  src: string | null | undefined;
  /** Shown when there is no address, the image fails to load, or its host is not allowed. */
  fallback?: ReactNode;
}

// next/image for a user-supplied picture, without the risk: an address on an
// unlisted host is shown with a plain <img> instead of throwing during render,
// and a missing or broken image shows `fallback`. The parent must be positioned
// (the image fills it).
export default function SafeImage({ src, fallback = null, alt, className, ...rest }: SafeImageProps) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) return <>{fallback}</>;

  if (!isOptimizableImage(src)) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`absolute inset-0 h-full w-full ${className ?? ''}`}
      />
    );
  }
  return <Image src={src} alt={alt} fill className={className} onError={() => setFailed(true)} {...rest} />;
}
