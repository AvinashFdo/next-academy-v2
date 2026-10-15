// The remote hosts the app shows images from. next.config.ts builds
// `images.remotePatterns` from this list, and SafeImage uses it to decide
// whether an address can go through next/image (an address outside the list
// would throw during render).

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';

export interface ImageHost {
  protocol: 'http' | 'https';
  hostname: string;
  port?: string;
  pathname: string;
}

const apiHost = (): ImageHost => {
  const url = new URL(API_URL);
  return {
    protocol: url.protocol === 'https:' ? 'https' : 'http',
    hostname: url.hostname,
    ...(url.port ? { port: url.port } : {}),
    // Uploaded course, instructor and profile images are served by the API.
    pathname: '/uploads/**',
  };
};

export const IMAGE_HOSTS: ImageHost[] = [
  apiHost(),
  // Profile photos of people who sign in with Google.
  { protocol: 'https', hostname: 'lh3.googleusercontent.com', pathname: '/**' },
];

/** True when next/image may be used for this address (local paths, blob/data URLs, or a listed host). */
export const isOptimizableImage = (src: string): boolean => {
  if (src.startsWith('/') || src.startsWith('blob:') || src.startsWith('data:')) return true;
  try {
    const url = new URL(src);
    return IMAGE_HOSTS.some(
      (h) => `${h.protocol}:` === url.protocol && h.hostname === url.hostname && (h.port ?? '') === url.port
    );
  } catch {
    return false;
  }
};
