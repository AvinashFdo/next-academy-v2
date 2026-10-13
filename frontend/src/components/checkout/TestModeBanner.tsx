// Shown only while Stripe is in test mode, decided by the publishable key
// prefix — so it can never appear against live keys.
export const isStripeTestMode = (): boolean =>
  (process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? '').startsWith('pk_test_');

export default function TestModeBanner() {
  if (!isStripeTestMode()) return null;

  return (
    <div className="flex justify-center px-4 sm:px-7 pt-[18px]">
      <div className="flex items-center gap-2.5 bg-butter border border-[#F5DDA6] rounded-[18px] py-1.5 pr-4 pl-1.5 text-[13px] leading-[1.4] text-[#5C4210] max-w-full">
        <span className="shrink-0 bg-sun text-[#3D2C08] rounded-full px-2.5 py-[5px] text-[11px] font-extrabold tracking-[.08em]">
          TEST MODE
        </span>
        <span>
          Demo mode — no real payment will be taken. Use test card{' '}
          <b className="whitespace-nowrap tabular-nums text-[#3D2C08]">4242 4242 4242 4242</b>.
        </span>
      </div>
    </div>
  );
}
