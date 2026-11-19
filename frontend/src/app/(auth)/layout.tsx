import Image from 'next/image';
import RedirectIfAuth from '@/components/auth/RedirectIfAuth';
import Logo from '@/components/common/Logo';

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <RedirectIfAuth>
      <div className="min-h-screen flex flex-wrap bg-white">
        {/* Left — form column */}
        <div className="flex-[1_1_480px] flex flex-col p-7 sm:p-8">
          <Logo variant="horizontal" className="h-11" />
          <main className="flex-1 flex items-center justify-center py-10">
            <div className="w-full max-w-[420px]">{children}</div>
          </main>
          <p className="text-[13px] text-faint">© 2026 Altitude Learning Lab · Privacy · Terms</p>
        </div>

        {/* Right — framed photo panel, hidden below ~900px */}
        <div className="hidden min-[900px]:block flex-[1_1_480px] min-h-[640px] p-4">
          <div className="relative h-full min-h-[640px] rounded-[32px] bg-tint-strong overflow-hidden p-3.5">
            {/* TODO(data): no learner-testimonial endpoint exists yet — using a
                marketing placeholder image and a static quote until one does. */}
            <Image
              src="/images/marketing/hero-1.jpg"
              alt=""
              fill
              className="object-cover rounded-card"
              priority
              sizes="50vw"
            />
            <div
              className="absolute inset-3.5 rounded-card"
              style={{ background: 'linear-gradient(180deg, rgba(22,27,38,0) 45%, rgba(22,27,38,.7) 100%)' }}
            />
            <div className="absolute left-10 right-10 bottom-10 text-white">
              <p className="text-[30px] leading-[1.2] font-extrabold tracking-[-0.02em]" style={{ textWrap: 'balance' } as React.CSSProperties}>
                &ldquo;The lessons fit into my lunch break, and I used the frameworks with my team the same week.&rdquo;
              </p>
              <div className="flex items-center gap-3 mt-[18px]">
                <Image
                  src="/images/marketing/experts-1.jpg"
                  alt=""
                  width={44}
                  height={44}
                  className="rounded-full object-cover border-2 border-white"
                />
                <div>
                  <div className="font-bold">Sarah M.</div>
                  <div className="text-[13px] opacity-85">Advanced Leadership</div>
                </div>
              </div>
            </div>
            <div className="absolute top-9 right-9 bg-white rounded-2xl px-4 py-3 flex gap-2.5 items-center shadow-[0_16px_36px_-16px_rgba(0,0,0,.35)]">
              <span aria-hidden="true" className="text-star text-base">★</span>
              <div>
                <div className="font-extrabold text-[15px] leading-tight">4.8/5</div>
                <div className="text-xs text-subtle">from 2,400+ learners</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </RedirectIfAuth>
  );
}
