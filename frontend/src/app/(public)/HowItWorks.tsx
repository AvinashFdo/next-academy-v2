'use client';

import { useState } from 'react';
import Image from 'next/image';
import { Play, Search, ClipboardCheck, GraduationCap } from 'lucide-react';
import ImageReel from '@/components/common/ImageReel';
import VideoModal from './VideoModal';

const HOW_IMAGES = ['/images/marketing/how-1.jpg', '/images/marketing/how-2.jpg', '/images/marketing/how-3.jpg', '/images/marketing/how-4.jpg'];

const STEPS = [
  { Icon: Search, n: 1, bg: 'bg-tint-strong', t: 'Find your course', d: 'Browse by subject or search for the exact skill you want to build.' },
  { Icon: GraduationCap, n: 2, bg: 'bg-butter', t: 'Learn at your pace', d: 'Watch lessons, complete exercises, and pick up right where you left off.' },
  { Icon: ClipboardCheck, n: 3, bg: 'bg-mint', t: 'Get certified', d: 'Pass the quiz and download a certificate you can share right away.' },
];

export default function HowItWorks() {
  const [videoOpen, setVideoOpen] = useState(false);

  return (
    <section className="bg-white">
      <div className="max-w-[1240px] mx-auto px-7 py-[100px] flex gap-14 items-center flex-wrap">
        {/* Framed reel */}
        <div className="flex-[1_1_480px] relative h-[520px]">
          <div className="absolute right-0 top-0 w-[78%] h-[86%] rounded-[32px] bg-tint-strong" />
          <div className="absolute left-0 bottom-0 w-[86%] h-[88%] rounded-[28px] overflow-hidden shadow-[0_30px_60px_-30px_rgba(30,50,90,.4)]">
            <ImageReel images={HOW_IMAGES} alt="Learner watching a course" className="absolute inset-0" />
            <button
              type="button"
              onClick={() => setVideoOpen(true)}
              className="absolute inset-0 grid place-items-center"
              aria-label="Play how it works video"
            >
              <span className="relative size-[84px]">
                <span className="play-pulse-ring absolute inset-0 rounded-full bg-accent" />
                <span className="absolute inset-0 rounded-full bg-accent text-white grid place-items-center">
                  <Play className="h-6 w-6 fill-white ml-1" />
                </span>
              </span>
            </button>
          </div>
          <div className="absolute right-1.5 bottom-10 bg-white rounded-[18px] p-3.5 flex items-center gap-3 shadow-[0_16px_40px_-16px_rgba(0,0,0,.3)]">
            <div className="relative size-11 rounded-full overflow-hidden bg-off shrink-0">
              <Image src="/images/marketing/experts-1.jpg" alt="" fill sizes="44px" className="object-cover" />
            </div>
            <div>
              <div className="font-bold text-sm">&quot;Finished in 5 weeks&quot;</div>
              <div className="text-xs text-subtle">Priya · Project Management</div>
            </div>
          </div>
        </div>

        {/* Steps */}
        <div className="flex-[1_1_400px]">
          <p className="text-[13px] font-bold tracking-[.1em] text-accent">HOW IT WORKS</p>
          <h2 className="mt-2.5 text-[clamp(32px,3.6vw,46px)] leading-[1.08] tracking-[-0.03em] font-extrabold text-balance">
            Learning that fits around your life
          </h2>
          <div className="flex flex-col gap-3.5 mt-8">
            {STEPS.map(({ Icon, n, bg, t, d }) => (
              <div key={n} className={`flex gap-[18px] items-start p-5 rounded-[20px] ${bg}`}>
                <span className="shrink-0 size-11 rounded-2xl bg-white grid place-items-center font-extrabold text-[17px]">
                  <Icon className="h-5 w-5 text-ink" />
                </span>
                <div>
                  <div className="font-bold text-lg">{t}</div>
                  <div className="text-[15px] text-muted mt-1 leading-relaxed">{d}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <VideoModal open={videoOpen} onOpenChange={setVideoOpen} title="Learning that fits around your life" />
    </section>
  );
}
