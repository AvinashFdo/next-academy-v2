import Link from 'next/link';
import Image from 'next/image';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export default function FinalCTA() {
  return (
    <section className="bg-ink px-7 pb-[90px]">
      <div className="max-w-[1240px] mx-auto bg-tint-strong rounded-[32px] px-8 sm:px-12 pt-11 flex items-end gap-7 flex-wrap overflow-hidden">
        <div className="flex-[1_1_420px] pb-11">
          <p className="text-sm font-semibold text-accent-deep">Ready when you are</p>
          <h2 className="mt-2 text-[clamp(28px,3vw,40px)] leading-[1.1] tracking-[-0.03em] font-extrabold text-balance">
            Your first lesson is only a minute away
          </h2>
          <p className="mt-3 text-base leading-relaxed text-body max-w-[460px]">
            Create your account, pick a course, and start learning at your own pace — on any device.
          </p>
          <div className="flex gap-3 mt-6 flex-wrap">
            <Link
              href="/register"
              className={buttonVariants({ variant: 'dark', size: 'lg' })}
            >
              Create your account
            </Link>
            <Link
              href="/catalog"
              className={cn(buttonVariants({ variant: 'outline', size: 'lg' }), 'hover:bg-white/50')}
            >
              Browse courses
            </Link>
          </div>
        </div>
        <div className="flex-[0_0_280px] h-[280px] relative">
          <div className="absolute left-0 right-0 bottom-0 h-[240px] rounded-t-full bg-accent" />
          <div className="absolute left-[30px] right-[30px] bottom-0 w-[220px] h-[270px] rounded-t-full overflow-hidden bg-[#B9D2F2]">
            <Image src="/images/marketing/cta-portrait.png" alt="" fill sizes="220px" className="object-cover" />
          </div>
        </div>
      </div>
    </section>
  );
}
