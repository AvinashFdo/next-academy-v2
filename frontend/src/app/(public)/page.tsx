import Link from 'next/link';
import HeroVisual from './HeroVisual';

export default function HomePage() {
  return (
    <main>
      {/* Hero */}
      <section
        className="min-h-[calc(100vh-64px)] flex items-center relative overflow-hidden bg-surface-1"
        style={{
          backgroundImage: 'radial-gradient(circle, rgba(13,15,31,0.045) 1px, transparent 1px)',
          backgroundSize: '28px 28px',
        }}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 w-full py-20 lg:py-28">
          <div className="grid lg:grid-cols-2 gap-12 lg:gap-20 items-center">

            {/* Left: editorial text column */}
            <div className="space-y-8">
              {/* Headline — two lines, second in brand blue */}
              <div>
                <h1 className="text-[3.25rem] sm:text-[4rem] lg:text-[4.5rem] font-bold tracking-tight text-brand-navy leading-[1.05]">
                  Learn new skills,
                </h1>
                <h1 className="text-[3.25rem] sm:text-[4rem] lg:text-[4.5rem] font-bold tracking-tight text-brand-blue leading-[1.05]">
                  advance your career.
                </h1>
              </div>

              {/* Subheadline */}
              <p className="text-lg text-slate-500 max-w-[420px] leading-relaxed">
                Expert-led courses built for real-world results.
                Learn at your own pace, on any device, at any skill level.
              </p>

              {/* CTAs */}
              <div className="flex flex-wrap items-center gap-3">
                <Link
                  href="/catalog"
                  className="inline-flex items-center justify-center bg-brand-blue text-white font-semibold px-6 py-3 rounded-lg hover:bg-brand-blue-vivid transition-colors duration-150 text-sm"
                >
                  Browse courses
                </Link>
                <Link
                  href="#how-it-works"
                  className="inline-flex items-center justify-center border border-slate-200 text-brand-navy font-semibold px-6 py-3 rounded-lg hover:bg-slate-50 transition-colors duration-150 text-sm"
                >
                  How it works
                </Link>
              </div>

              {/* Social proof row */}
              <div className="flex flex-wrap items-center gap-3 text-sm text-slate-400">
                <span>48 courses</span>
                <span className="w-1 h-1 rounded-full bg-slate-300 inline-block" />
                <span>94% completion rate</span>
                <span className="w-1 h-1 rounded-full bg-slate-300 inline-block" />
                <span>4.8 average rating</span>
              </div>
            </div>

            {/* Right: animated geometric visual */}
            <div className="hidden lg:flex justify-center">
              <HeroVisual />
            </div>

          </div>
        </div>
      </section>
    </main>
  );
}
