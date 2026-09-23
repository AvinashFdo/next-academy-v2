'use client';

import dynamic from 'next/dynamic';

// `ssr: false` is only allowed inside a Client Component, so this thin
// wrapper exists purely to isolate that from the (Server Component) home
// page. HeroVisual is purely decorative and framer-motion-driven — not
// needed for initial paint, so it's lazy-loaded out of the home route's
// critical-path bundle and skipped entirely during SSR.
const HeroVisual = dynamic(() => import('./HeroVisual'), { ssr: false });

export default HeroVisual;
