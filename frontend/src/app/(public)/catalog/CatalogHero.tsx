import Link from 'next/link';
import { GraduationCap, Search } from 'lucide-react';
import ImageReel from '@/components/common/ImageReel';

const REEL_IMAGES = [
  '/images/marketing/catalog-1.jpg',
  '/images/marketing/catalog-2.jpg',
  '/images/marketing/catalog-3.jpg',
  '/images/marketing/catalog-4.jpg',
];

interface CatalogHeroProps {
  totalCourses: number;
  totalCategories: number;
}

export default function CatalogHero({ totalCourses, totalCategories }: CatalogHeroProps) {
  return (
    <section className="relative bg-white overflow-hidden">
      <div
        className="absolute inset-0"
        style={{
          background: 'linear-gradient(120deg, #DCEAFB 0%, #EFF5FD 55%, #FFF3DF 100%)',
          clipPath: 'polygon(0 0, 100% 0, 100% 86%, 0 100%)',
        }}
      />
      <div className="relative max-w-[1240px] mx-auto px-7 pt-9 pb-[90px] flex items-center gap-10 flex-wrap">
        <div className="flex-[1_1_480px]">
          <p className="text-[13px] text-muted">
            <Link href="/" className="cursor-pointer text-ink font-semibold hover:text-accent transition-colors">
              Home
            </Link>{' '}
            / Courses
          </p>
          <h1 className="mt-10 text-[clamp(40px,5vw,64px)] leading-[1.04] tracking-[-0.035em] font-extrabold">
            Find your <span className="text-accent">next</span> course
          </h1>
          <p className="mt-4 text-lg leading-relaxed text-[#475062] max-w-[520px]">
            Browse our full catalogue of expert-led courses and start learning today.
          </p>

          {/* Search — plain GET form, no client JS needed; lands back on this
              server component with `?search=` picked up by CatalogClient. */}
          <form action="/catalog" method="GET" className="mt-7 flex items-center gap-2.5 bg-white rounded-2xl p-2 pl-[18px] max-w-[540px] shadow-[0_16px_40px_-20px_rgba(40,70,120,.3)]">
            <Search className="h-4 w-4 text-faint shrink-0" />
            <input
              type="text"
              name="search"
              placeholder="What do you want to learn?"
              className="flex-1 text-[15px] text-ink placeholder:text-faint bg-transparent outline-none min-w-0"
            />
            <button
              type="submit"
              className="shrink-0 rounded-[11px] bg-ink text-white font-bold text-sm px-5 py-3 hover:bg-ink-soft transition-colors"
            >
              Search
            </button>
          </form>
        </div>

        <div className="flex-[0_1_420px] h-[360px] relative min-w-[300px]">
          <div
            className="absolute right-2.5 bottom-0 w-[340px] h-[340px] rounded-full"
            style={{ background: 'conic-gradient(from 200deg, #2F6FDB 0 50%, transparent 50% 100%)' }}
          />
          <div className="absolute right-[60px] bottom-0 w-[250px] h-[320px] rounded-t-full overflow-hidden bg-[#B9D2F2]">
            <ImageReel images={REEL_IMAGES} alt="Learners exploring courses" />
          </div>
          <div className="absolute left-0 top-[60px] bg-white rounded-2xl px-3.5 py-2.5 text-sm font-bold shadow-[0_12px_30px_-14px_rgba(0,0,0,.3)] flex items-center gap-2">
            <GraduationCap className="h-4 w-4 text-accent" />
            Certificate included
          </div>
          <div className="absolute left-6 bottom-10 bg-ink text-white rounded-2xl px-3.5 py-2.5 text-sm font-bold">
            {totalCourses} course{totalCourses === 1 ? '' : 's'} · {totalCategories} categor{totalCategories === 1 ? 'y' : 'ies'}
          </div>
        </div>
      </div>
    </section>
  );
}
