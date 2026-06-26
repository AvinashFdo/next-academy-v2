import RedirectIfAuth from '@/components/auth/RedirectIfAuth';

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <RedirectIfAuth>
      <div className="min-h-screen flex">
        {/* Left panel - branding */}
        <div className="hidden md:flex md:w-[45%] lg:w-[52%] relative flex-col justify-between p-12 overflow-hidden bg-brand-navy">
          {/* Grain texture overlay */}
          <div className="absolute inset-0 pointer-events-none" style={{ opacity: 0.04 }}>
            <svg className="w-full h-full" xmlns="http://www.w3.org/2000/svg">
              <filter id="grain">
                <feTurbulence type="fractalNoise" baseFrequency="0.65" numOctaves="3" stitchTiles="stitch" />
                <feColorMatrix type="saturate" values="0" />
              </filter>
              <rect width="100%" height="100%" filter="url(#grain)" />
            </svg>
          </div>

          {/* Wordmark */}
          <div className="relative z-10">
            <p className="text-xl font-bold tracking-tight select-none">
              <span className="text-white">[NEXT]</span>
              <span className="text-brand-blue ml-2 font-semibold">Academy</span>
            </p>
          </div>

          {/* Tagline */}
          <div className="relative z-10">
            <p className="text-5xl font-bold leading-[1.1] tracking-tight">
              <span className="text-white">Knowledge that</span>
              <br />
              <span className="text-brand-blue">compounds.</span>
            </p>
          </div>

          {/* Stats */}
          <div className="relative z-10 flex items-center gap-6 text-sm">
            <span className="text-slate-400">2,400+ learners</span>
            <div className="w-px h-3 bg-slate-700" />
            <span className="text-slate-400">48 courses</span>
            <div className="w-px h-3 bg-slate-700" />
            <span className="text-slate-400">94% completion rate</span>
          </div>
        </div>

        {/* Right panel - form area */}
        <div className="flex-1 flex items-center justify-center bg-white p-6 sm:p-10">
          <div className="w-full max-w-sm">
            {children}
          </div>
        </div>
      </div>
    </RedirectIfAuth>
  );
}
