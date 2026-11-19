import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { BadgeCheck, Check, ListChecks, MonitorSmartphone, Presentation, Star, Users } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export const metadata: Metadata = {
  title: 'About us',
  description: 'Practical, expert-led online courses with certificates anyone can verify. Find out who we are and how Altitude works.',
};

// The real average across published reviews. The chip is hidden when there are none yet.
async function getAverageRating(): Promise<number | null> {
  const api = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';
  try {
    const res = await fetch(`${api}/api/reviews/summary`, { next: { revalidate: 300 } });
    if (!res.ok) return null;
    const data = (await res.json()) as { average: number | null; count: number };
    return data.count > 0 && data.average ? Math.round(data.average * 10) / 10 : null;
  } catch {
    return null;
  }
}

const MISSION_POINTS = [
  'Learn by doing, not just watching',
  'Short lessons you can finish in one sitting',
  'Clear progress from your first lesson to your certificate',
];

const DIFFERENT = [
  { icon: ListChecks, tile: 'bg-lavender', iconColour: 'text-lavender-text', title: 'Short, focused modules', body: 'Each course is split into modules with clear outcomes, so you always know what you are learning and why.' },
  { icon: BadgeCheck, tile: 'bg-mint', iconColour: 'text-mint-text', title: 'Certificates anyone can verify', body: 'Every certificate has a unique number and QR code. Employers can check it in seconds on our verify page.' },
  { icon: Presentation, tile: 'bg-butter', iconColour: 'text-butter-text', title: 'Quizzes that make it stick', body: 'Quick checks after lessons and assessments at the end of each module help you remember what matters.' },
  { icon: MonitorSmartphone, tile: 'bg-tint-strong', iconColour: 'text-accent-deep', title: 'Learn on any device', body: 'Start on your laptop, carry on from your phone. Your progress is saved after every lesson.' },
];

const STEPS = [
  { image: '/images/marketing/how-1.jpg', title: 'Find your course', body: 'Browse by subject or search for a skill. Every course page shows its modules, lessons and what you will be able to do by the end.' },
  { image: '/images/marketing/how-2.jpg', title: 'Learn in short modules', body: 'Watch, read and practise at your own pace. Your progress saves as you go, so you can pick up where you left off.' },
  { image: '/images/marketing/how-3.jpg', title: 'Check what you know', body: 'Quizzes and module assessments help the learning stick. Pass them to unlock the next part of the course.' },
  { image: '/images/marketing/how-4.jpg', title: 'Earn your certificate', body: 'Finish the course to get a certificate with its own number and QR code, ready to download and share.' },
];

// Placeholder people: replace the names, roles and bios before launch.
const TEAM = [
  { initials: 'JC', name: 'James Carter', role: 'Founder and Director', bio: 'Spent 15 years leading learning teams before starting Altitude to make training people actually finish.', tint: 'bg-tint-strong text-accent-deep' },
  { initials: 'EH', name: 'Dr Eleanor Hart', role: 'Head of Learning', bio: 'Shapes how every course is designed, assessed and kept up to date with our instructors.', tint: 'bg-lavender text-lavender-text' },
  { initials: 'PN', name: 'Priya Nair', role: 'Learning Designer', bio: 'Turns expert knowledge into short, clear modules with quizzes that test what matters.', tint: 'bg-mint text-mint-text' },
  { initials: 'TR', name: 'Tom Reid', role: 'Learner Support Lead', bio: 'Looks after learners from sign-up to certificate, and answers most of our contact form.', tint: 'bg-butter text-butter-text' },
];

const section = 'py-14 md:py-[104px]';
const lead = 'text-[17px] leading-[1.7] text-body text-pretty';

export default async function AboutPage() {
  const rating = await getAverageRating();

  return (
    <main>
      {/* Hero */}
      <section className="bg-gradient-to-b from-white from-30% to-tint">
        <div className="content-wrap grid items-center gap-8 py-11 md:grid-cols-[1.05fr_1fr] md:gap-14 md:py-[88px]">
          <div>
            <p className="eyebrow">About Altitude Learning Lab</p>
            <h1 className="heading-display mt-3.5">
              Skills that lift your career <span className="text-accent">to new heights.</span>
            </h1>
            <p className={cn(lead, 'mt-5 max-w-[560px] text-lg')}>
              We make practical, expert-led online courses for people who want to get better at their work. Learn at your own pace, prove what you know, and earn a certificate anyone can check.
            </p>
            <div className="mt-7 flex flex-wrap gap-3 [&>a]:max-sm:flex-1 [&>a]:max-sm:basis-full">
              <Link href="/catalog" className={buttonVariants({ variant: 'primary', size: 'lg' })}>Browse all courses</Link>
              <Link href="#how" className={buttonVariants({ variant: 'outline', size: 'lg' })}>How it works</Link>
            </div>
          </div>
          <div className="relative">
            <div className="rounded-frame bg-tint-strong p-3">
              <div className="relative h-[260px] overflow-hidden rounded-[20px] sm:h-[360px] lg:h-[470px]">
                <Image src="/images/marketing/hero-2.jpg" alt="A learner taking notes beside a laptop" fill priority sizes="(min-width: 1024px) 560px, 100vw" className="object-cover" />
              </div>
            </div>
            <div className="absolute -left-3.5 bottom-7 flex items-center gap-2.5 rounded-2xl bg-white px-3.5 py-3 shadow-modal max-sm:left-2">
              <span aria-hidden="true" className="grid size-[34px] place-items-center rounded-[10px] bg-mint text-success-text"><Check className="size-4" strokeWidth={3} /></span>
              <div>
                <div className="text-sm font-extrabold">Certificates you can verify</div>
                <div className="text-xs text-subtle">Every one has its own number</div>
              </div>
            </div>
            {rating !== null && (
              <div className="absolute -right-3 top-6 hidden items-center gap-1.5 rounded-full bg-white px-3.5 py-2 text-[13px] font-bold shadow-modal sm:flex">
                <Star className="size-3.5 fill-star text-star" aria-hidden="true" />
                {rating.toFixed(1)} average course rating
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Mission */}
      <section className={section}>
        <div className="content-wrap grid items-start gap-8 md:grid-cols-2 md:gap-14">
          <div>
            <p className="eyebrow">Our mission</p>
            <h2 className="heading-section mt-2.5">Make professional learning practical, flexible and worth your time.</h2>
          </div>
          <div className="flex flex-col gap-[18px]">
            <p className={lead}>Too many online courses are long, generic and hard to finish. We think learning should fit around your week, focus on what you will actually use, and end with something you can show for it.</p>
            <p className={lead}>So every Altitude course is built by people who do the work every day, broken into short modules, and checked with quizzes and assessments along the way.</p>
            <ul className="mt-1.5 flex flex-col gap-3">
              {MISSION_POINTS.map((p) => (
                <li key={p} className="flex items-start gap-3 text-base font-semibold">
                  <span aria-hidden="true" className="grid size-[26px] shrink-0 place-items-center rounded-lg bg-tint-strong text-accent-deep"><Check className="size-3.5" strokeWidth={3} /></span>
                  {p}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* What makes us different */}
      <section className="bg-tint [clip-path:polygon(0_4%,100%_0,100%_96%,0_100%)]">
        <div className={cn('content-wrap', section)}>
          <div className="max-w-[720px]">
            <p className="eyebrow text-accent-deep">What makes us different</p>
            <h2 className="heading-section mt-2.5">Built for people with busy lives and real goals.</h2>
          </div>
          <div className="mt-9 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="grid gap-3 rounded-frame bg-white p-3 sm:col-span-2 md:grid-cols-2">
              <div className="relative min-h-[220px] overflow-hidden rounded-[20px]">
                <Image src="/images/marketing/experts-2.jpg" alt="An instructor recording a lesson" fill sizes="(min-width: 1024px) 400px, 100vw" className="object-cover" />
              </div>
              <div className="flex flex-col px-4 pb-4 pt-[18px]">
                <span aria-hidden="true" className="grid size-11 place-items-center rounded-[13px] bg-sun"><Users className="size-5" /></span>
                <h3 className="mt-4 text-[21px] font-bold tracking-[-0.01em]">Taught by practitioners</h3>
                <p className={cn(lead, 'mt-2 text-[15px]')}>Our instructors lead teams, run projects and ship products. They teach the methods they use at work, with examples from the real world.</p>
              </div>
            </div>
            {DIFFERENT.map(({ icon: Icon, tile, iconColour, title, body }) => (
              <div key={title} className={cn('rounded-frame p-[26px]', tile)}>
                <span aria-hidden="true" className={cn('grid size-11 place-items-center rounded-[13px] bg-white', iconColour)}><Icon className="size-5" /></span>
                <h3 className="mt-4 text-[21px] font-bold tracking-[-0.01em]">{title}</h3>
                <p className={cn(lead, 'mt-2 text-[15px]')}>{body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how" className={cn(section, 'scroll-mt-20')}>
        <div className="content-wrap">
          <div className="flex flex-wrap items-end justify-between gap-5">
            <div className="max-w-[640px]">
              <p className="eyebrow">How it works</p>
              <h2 className="heading-section mt-2.5">From first lesson to certificate in four steps.</h2>
            </div>
            <Link href="/catalog" className={buttonVariants({ variant: 'outline' })}>Browse all courses</Link>
          </div>
          <ol className="mt-9 grid gap-[18px] sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((s, i) => (
              <li key={s.title} className="rounded-card bg-off px-2.5 pb-5 pt-2.5">
                <div className="relative aspect-[16/10] overflow-hidden rounded-2xl">
                  <Image src={s.image} alt="" fill sizes="(min-width: 1024px) 290px, (min-width: 640px) 45vw, 100vw" className="object-cover" />
                </div>
                <div className="px-2.5 pt-4">
                  <span className={cn('inline-grid size-[30px] place-items-center rounded-full text-sm font-extrabold text-white', i === 3 ? 'bg-accent' : 'bg-ink')}>{i + 1}</span>
                  <h3 className="mt-3 text-lg font-bold">{s.title}</h3>
                  <p className={cn(lead, 'mt-1.5 text-[15px]')}>{s.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Team (placeholder people) */}
      <section className={cn(section, 'bg-off')}>
        <div className="content-wrap">
          <div className="max-w-[680px]">
            <p className="eyebrow">Our team</p>
            <h2 className="heading-section mt-2.5">The people behind Altitude.</h2>
            <p className={cn(lead, 'mt-3.5')}>A small team of educators, designers and industry experts who care about learning that works.</p>
          </div>
          <ul className="mt-9 grid grid-cols-2 gap-3 md:gap-[18px] lg:grid-cols-4">
            {TEAM.map((t) => (
              <li key={t.name} className="rounded-card border border-border bg-white p-[22px]">
                <span aria-hidden="true" className={cn('grid size-[72px] place-items-center rounded-full text-2xl font-extrabold', t.tint)}>{t.initials}</span>
                <h3 className="mt-4 text-[17px] font-bold">{t.name}</h3>
                <div className="mt-0.5 text-sm font-semibold text-accent">{t.role}</div>
                <p className="mt-2.5 text-sm leading-relaxed text-muted">{t.bio}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Final CTA */}
      <section className={section}>
        <div className="content-wrap">
          <div className="grid items-center gap-8 rounded-frame bg-tint-strong p-6 md:grid-cols-[1.2fr_1fr] md:p-12">
            <div>
              <h2 className="heading-section">Ready to start climbing?</h2>
              <p className={cn(lead, 'mt-3.5 max-w-[520px]')}>Pick a course today and learn at a pace that suits you. Your first lesson is only a few minutes away.</p>
              <div className="mt-[26px] flex flex-wrap gap-3 [&>a]:max-sm:flex-1 [&>a]:max-sm:basis-full">
                <Link href="/catalog" className={buttonVariants({ variant: 'primary', size: 'lg' })}>Browse all courses</Link>
                <Link href="/contact" className={buttonVariants({ variant: 'outline', size: 'lg' })}>Contact us</Link>
              </div>
            </div>
            <div className="rounded-frame bg-white p-3">
              <div className="relative h-[220px] overflow-hidden rounded-[20px] md:h-[340px]">
                <Image src="/images/marketing/cta-portrait.png" alt="A smiling learner holding a notebook" fill sizes="(min-width: 768px) 440px, 100vw" className="object-cover" />
              </div>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
