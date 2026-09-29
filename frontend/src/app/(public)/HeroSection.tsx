'use client';

import { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Award, Check, Play, Star } from 'lucide-react';
import ImageReel from '@/components/common/ImageReel';
import VideoModal from './VideoModal';
import ContinueLearningCard from './ContinueLearningCard';

const HERO_IMAGES = ['/images/marketing/hero-1.jpg', '/images/marketing/hero-2.jpg', '/images/marketing/hero-3.jpg', '/images/marketing/hero-4.jpg'];
const EXPERT_AVATARS = ['/images/marketing/experts-1.jpg', '/images/marketing/experts-2.jpg', '/images/marketing/experts-3.jpg', '/images/marketing/experts-4.jpg'];

const STATS = [
  // TODO(data): replace with a public platform-stats endpoint once one exists.
  { value: '2,400+', label: 'Learners enrolled' },
  { value: '48', label: 'Expert courses' },
  { value: '94%', label: 'Completion rate', accent: true },
  { value: '4.8/5', label: 'Average rating' },
];

// Exact positions/colours/icons/delays from the mockup's `tiles` array
// (NEXT Academy Redesign v2.dc.html, ~line 619) — glyphs mapped to the
// closest lucide-react equivalent: ✓ → Check, ▶ → Play, A+ → Award, ★ → Star.
const FLOAT_TILES = [
  { Icon: Check, bg: '#FFD98A', style: { left: '8%', top: '90px', rotate: '-8deg' }, delay: '0s' },
  { Icon: Play, bg: '#9DC2F5', style: { left: '86%', top: '150px', rotate: '9deg' }, delay: '1.2s' },
  { Icon: Award, bg: '#C9C0F5', style: { left: '13%', top: '330px', rotate: '6deg' }, delay: '2.1s' },
  { Icon: Star, bg: '#A9DEC2', style: { left: '80%', top: '360px', rotate: '-6deg' }, delay: '0.6s' },
];

interface HeroSectionProps {
  skillPills: string[];
}

export default function HeroSection({ skillPills }: HeroSectionProps) {
  const [videoOpen, setVideoOpen] = useState(false);
  const tickerPills = skillPills.length > 0 ? skillPills : ['Leadership', 'Data Analysis', 'UX Design', 'Marketing', 'Public Speaking', 'Python'];
  const loopedPills = [...tickerPills, ...tickerPills];

  return (
    <section
      className="relative overflow-hidden"
      style={{ background: 'linear-gradient(180deg, #FFFFFF 0%, #FFFFFF 35%, #EAF2FC 100%)' }}
    >
      {/* Floating pastel icon tiles — z-0: above the section's gradient
          background, below the headline/bento content (z-10) that sits on
          top of them in the DOM further down this section. */}
      <div className="absolute inset-0 z-0 hidden lg:block pointer-events-none overflow-hidden" aria-hidden="true">
        {FLOAT_TILES.map(({ Icon, bg, style, delay }, i) => (
          <div
            key={i}
            className="float-tile absolute size-[58px] rounded-2xl shadow-[0_14px_30px_-14px_rgba(0,0,0,.35)] flex items-center justify-center"
            style={{ background: bg, left: style.left, top: style.top, rotate: style.rotate, animationDelay: delay }}
          >
            <Icon className="h-5 w-5 text-ink" strokeWidth={2.5} />
          </div>
        ))}
      </div>

      {/* Headline */}
      <div className="relative z-10 max-w-[980px] mx-auto px-7 pt-[84px] pb-11 text-center">
        <h1 className="text-[clamp(44px,6.4vw,84px)] leading-[1.02] tracking-[-0.035em] font-extrabold text-balance">
          Learn new skills,<br />
          <span className="text-accent">advance your career.</span>
        </h1>
        <svg width="260" height="22" viewBox="0 0 260 22" className="block mx-auto mt-2.5" aria-hidden="true">
          <path d="M4 14 C 60 2, 120 22, 180 10 S 240 8, 256 12" fill="none" stroke="#3FB984" strokeWidth="4" strokeLinecap="round" />
        </svg>
        <p className="mt-5 mx-auto max-w-[620px] text-xl leading-relaxed text-body text-pretty">
          Expert-led courses built for real-world results. Learn at your own pace, on any device, at any skill level.
        </p>
        <div className="flex justify-center mt-7">
          <Link
            href="/catalog"
            className="inline-flex items-center justify-center rounded-xl bg-accent text-white font-bold text-base px-7 py-[15px] shadow-[0_8px_24px_-8px_rgba(47,111,219,.5)] hover:bg-accent-hover transition-colors"
          >
            Browse courses
          </Link>
        </div>
      </div>

      {/* Bento grid */}
      <div className="relative z-10 max-w-[1240px] mx-auto px-7 pt-2.5 pb-[90px] flex flex-col gap-4">
        {/* Row 1 */}
        <div className="flex gap-4 flex-wrap">
          {/* Hero reel card */}
          <div className="flex-[1.5_1_440px] h-[380px] relative rounded-[28px] bg-tint-strong p-3">
            <div className="relative w-full h-full rounded-[20px] overflow-hidden">
              <ImageReel images={HERO_IMAGES} alt="Learners studying" className="absolute inset-0" />
              <div
                className="absolute inset-0"
                style={{ background: 'linear-gradient(180deg, rgba(22,27,38,0) 55%, rgba(22,27,38,.55) 100%)' }}
              />
              <div className="absolute top-4 left-4 bg-white rounded-full px-3.5 py-1.5 text-[13px] font-bold flex items-center gap-1.5">
                <Star className="h-3.5 w-3.5 fill-star text-star" /> 4.8/5 average rating
              </div>
              <button
                type="button"
                onClick={() => setVideoOpen(true)}
                className="absolute left-[18px] bottom-[18px] flex items-center gap-3 text-white text-left"
              >
                <span className="relative size-12 shrink-0">
                  <span className="play-pulse-ring absolute inset-0 rounded-full bg-white" />
                  <span className="absolute inset-0 rounded-full bg-white text-accent grid place-items-center">
                    <Play className="h-4 w-4 fill-accent ml-0.5" />
                  </span>
                </span>
                <span>
                  <span className="block font-bold text-base">See how learning works</span>
                  <span className="block text-[13px] opacity-85">1:24 · Course tour</span>
                </span>
              </button>
            </div>
          </div>

          {/* Experts + ticker column */}
          <div className="flex-[1_1_260px] h-[380px] flex flex-col gap-4">
            <div className="bg-butter rounded-[28px] p-[22px_24px]">
              <div className="flex">
                {EXPERT_AVATARS.map((src, i) => (
                  <div key={i} className="relative size-11 rounded-full overflow-hidden border-[3px] border-butter -mr-2.5 bg-butter">
                    <Image src={src} alt="" fill sizes="44px" className="object-cover" />
                  </div>
                ))}
              </div>
              <div className="text-xl font-bold leading-tight mt-3.5 tracking-[-0.01em]">Learn from industry experts</div>
              <div className="text-sm text-muted mt-1.5">Real practitioners, practical lessons.</div>
            </div>
            <div className="flex-1 min-h-0 bg-lavender rounded-[28px] overflow-hidden relative px-5">
              <div
                className="absolute inset-0 z-[2] pointer-events-none"
                style={{ background: 'linear-gradient(180deg, #E9E4FB 0%, rgba(233,228,251,0) 22%, rgba(233,228,251,0) 78%, #E9E4FB 100%)' }}
              />
              <div className="ticker-track flex flex-col gap-2.5 py-4">
                {loopedPills.map((pill, i) => (
                  <span
                    key={i}
                    className="self-start flex items-center gap-2.5 rounded-full bg-white px-4 py-2.5 text-sm font-semibold text-ink"
                  >
                    <span
                      className="size-5 rounded-[6px] shrink-0"
                      style={{ background: ['#2F6FDB', '#F2A93B', '#7B6CE0', '#3FB984'][i % 4] }}
                    />
                    {pill}
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* Dark stats card */}
          <div className="flex-[1_1_300px] h-[380px] bg-ink text-white rounded-[28px] p-[26px] flex flex-col relative overflow-hidden">
            <div className="grid grid-cols-2 gap-x-[12px] gap-y-[18px]">
              {STATS.map((stat) => (
                <div key={stat.label}>
                  <div className={`text-[30px] font-extrabold tracking-[-0.02em] ${stat.accent ? 'text-accent-soft' : ''}`}>
                    {stat.value}
                  </div>
                  <div className="text-[13px] text-[#B9C2D1]">{stat.label}</div>
                </div>
              ))}
            </div>
            <div className="mt-[22px] text-2xl leading-tight font-medium">
              Build skills.<br /><b className="font-extrabold">Grow your career.</b>
            </div>
            <div className="flex-1 relative -mx-[26px] -mb-[26px] mt-[14px] min-h-0">
              <svg viewBox="0 0 300 160" preserveAspectRatio="none" className="absolute inset-0 w-full h-full" aria-hidden="true">
                <path d="M0 150 L0 130 L40 118 L80 124 L120 96 L160 102 L200 70 L240 58 L300 20 L300 160 L0 160 Z" fill="#2F6FDB" opacity=".35" />
                <path d="M0 130 L40 118 L80 124 L120 96 L160 102 L200 70 L240 58 L300 20" fill="none" stroke="#8FB8F5" strokeWidth="3" />
              </svg>
            </div>
          </div>
        </div>

        {/* Row 2 */}
        <div className="flex gap-4 flex-wrap">
          <div className="flex-[2_1_560px] bg-[#EEF3F9] rounded-[28px] p-3.5 grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}>
            <ContinueLearningCard />
            <div className="bg-sun rounded-[20px] p-[18px] flex flex-col justify-between gap-4">
              <span className="size-9 rounded-[11px] bg-white grid place-items-center">
                <Play className="h-3.5 w-3.5 fill-ink" />
              </span>
              <div>
                <div className="font-bold text-base leading-tight">Interactive lessons</div>
                <div className="text-[13px] text-[#5A4A22] mt-1">Video, quizzes &amp; exercises</div>
              </div>
            </div>
            <div className="bg-tint-mid rounded-[20px] p-[18px] flex flex-col justify-between gap-4">
              <div className="text-[30px] font-extrabold tracking-[-0.02em] leading-none">24/7</div>
              <div>
                <div className="font-bold text-base leading-tight">Learn at your own pace</div>
                <div className="text-[13px] text-[#2B3F63] mt-1">On any device</div>
              </div>
            </div>
          </div>

          <div className="flex-[1_1_300px] bg-mint rounded-[28px] p-6 flex gap-4 items-center">
            <div className="flex-1">
              <div className="text-xl font-bold leading-tight tracking-[-0.01em]">Earn a certificate you can share</div>
              <div className="text-sm text-[#44574C] mt-2">Add it to your CV and LinkedIn the day you finish.</div>
            </div>
            <div className="relative w-[110px] h-[140px] rounded-[18px] overflow-hidden rotate-[4deg] shadow-[0_10px_24px_-10px_rgba(0,0,0,.3)] shrink-0 bg-[#C5E3D2]">
              <Image src="/images/marketing/certificate.jpg" alt="" fill sizes="110px" className="object-cover" />
            </div>
          </div>
        </div>
      </div>

      <VideoModal open={videoOpen} onOpenChange={setVideoOpen} title="See how learning works" />
    </section>
  );
}
