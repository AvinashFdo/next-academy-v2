import type { Metadata } from 'next';
import Image from 'next/image';
import { QrCode, Link2 } from 'lucide-react';
import VerifyLookup from './VerifyLookup';

export const metadata: Metadata = {
  title: 'Verify a certificate',
  description: 'Enter a certificate number to confirm it is genuine and see who it was awarded to.',
};

// `?number=` runs the lookup on load, so a plain GET form works without JavaScript.
export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ number?: string | string[] }> }) {
  const { number } = await searchParams;
  const initial = typeof number === 'string' ? number : '';

  return (
    <main>
      <section className="bg-gradient-to-b from-white to-tint">
        <div className="content-wrap pb-12 pt-10 md:pb-[88px] md:pt-20">
          <div className="mx-auto max-w-[720px] text-center">
            <p className="eyebrow">Certificate check</p>
            <h1 className="heading-title mt-3">Verify a certificate</h1>
            <p className="mx-auto mt-3.5 max-w-[560px] text-[17px] leading-relaxed text-body text-pretty">
              Enter the certificate number to confirm a certificate is genuine and see who it was awarded to.
            </p>
          </div>
          <VerifyLookup initialNumber={initial} />
        </div>
      </section>

      <section className="content-wrap pb-14 pt-12 md:pb-24 md:pt-20">
        <h2 className="text-[clamp(26px,3vw,34px)] font-extrabold tracking-[-0.03em]">Where to find the number</h2>
        <div className="mt-[22px] grid gap-4 md:grid-cols-3">
          <div className="rounded-card bg-header px-3.5 pb-5 pt-3.5">
            <div className="relative h-44 overflow-hidden rounded-2xl bg-white">
              <Image src="/images/marketing/certificate.jpg" alt="" fill sizes="(min-width: 768px) 360px, 100vw" className="object-cover" />
              <span aria-hidden="true" className="absolute bottom-3.5 left-[calc(50%-128px)] h-[30px] w-[78px] rounded-lg border-[2.5px] border-accent max-[420px]:hidden" />
            </div>
            <h3 className="mx-1.5 mt-4 text-[17px] font-bold">On the certificate</h3>
            <p className="mx-1.5 mt-1.5 text-sm leading-relaxed text-muted">The number is printed on the certificate, next to the QR code.</p>
          </div>
          <div className="rounded-card bg-mint px-3.5 pb-5 pt-3.5">
            <div className="grid h-44 place-items-center rounded-2xl bg-white">
              <QrCode className="size-24 text-ink" strokeWidth={1.4} aria-hidden="true" />
            </div>
            <h3 className="mx-1.5 mt-4 text-[17px] font-bold">Scan the QR code</h3>
            <p className="mx-1.5 mt-1.5 text-sm leading-relaxed text-body">Scanning it with a phone camera opens the result straight away, with no typing needed.</p>
          </div>
          <div className="rounded-card bg-lavender px-3.5 pb-5 pt-3.5">
            <div className="flex h-44 flex-col justify-center gap-2 rounded-2xl bg-white p-5">
              <div className="flex items-center gap-1.5 text-xs font-bold text-subtle"><Link2 className="size-3.5" aria-hidden="true" />Shared link</div>
              <div className="flex h-10 items-center overflow-hidden text-ellipsis whitespace-nowrap rounded-control border border-border-strong px-3 text-[13px] font-semibold text-body">
                altitudelearninglab.com/certificates/verify/ALL-2026-004817
              </div>
            </div>
            <h3 className="mx-1.5 mt-4 text-[17px] font-bold">From a shared link</h3>
            <p className="mx-1.5 mt-1.5 text-sm leading-relaxed text-body">Learners can share a link from their Certificates page. The number is at the end of it.</p>
          </div>
        </div>
      </section>
    </main>
  );
}
