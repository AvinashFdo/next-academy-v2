'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Check, CircleAlert, CircleHelp, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import api from '@/lib/api';
import { isCertificateNumber, normaliseCertificateNumber } from '@/lib/certificateNumber';
import { cn } from '@/lib/utils';

type Phase = 'idle' | 'checking' | 'notfound' | 'found';

const MSG = {
  missing: 'Enter a certificate number.',
  invalid: 'That doesn’t look like a certificate number. It should look like ALL-2026-004817.',
  busy: 'Too many checks. Please wait a minute and try again.',
  failed: 'We couldn’t check that right now. Please try again in a moment.',
};

export default function VerifyLookup({ initialNumber }: { initialNumber: string }) {
  const router = useRouter();
  const [value, setValue] = useState(initialNumber);
  const [phase, setPhase] = useState<Phase>('idle');
  const [error, setError] = useState('');
  const [checked, setChecked] = useState('');
  const started = useRef(false);

  const check = useCallback(async (raw: string) => {
    const number = normaliseCertificateNumber(raw);
    setValue(number); // write the tidied value back into the field
    setChecked(number);
    setError('');
    if (!number) {
      setPhase('idle');
      setError(MSG.missing);
      return;
    }
    if (!isCertificateNumber(number)) {
      setPhase('idle');
      setError(MSG.invalid);
      return;
    }
    setPhase('checking');
    try {
      await api.get('/api/certificates/lookup', { params: { number } });
      setPhase('found');
      router.replace(`/certificates/verify/${encodeURIComponent(number)}`);
    } catch (err) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      if (status === 404) setPhase('notfound');
      else {
        setPhase('idle');
        setError(status === 429 ? MSG.busy : MSG.failed);
      }
    }
  }, [router]);

  // `?number=` runs the lookup on load.
  useEffect(() => {
    if (initialNumber && !started.current) {
      started.current = true;
      void check(initialNumber);
    }
  }, [initialNumber, check]);

  const busy = phase === 'checking' || phase === 'found';

  return (
    <div className="mx-auto mt-8 max-w-[720px] rounded-frame border border-border bg-white p-5 shadow-modal sm:p-7">
      <form
        noValidate
        method="get"
        action="/certificates/verify"
        role="search"
        aria-label="Certificate lookup"
        onSubmit={(e) => {
          e.preventDefault();
          void check(value);
        }}
      >
        <label htmlFor="vf-num" className="mb-1.5 block text-[15px] font-bold">Certificate number</label>
        <div className="flex flex-col gap-3 min-[560px]:flex-row">
          <Input
            id="vf-num"
            name="number"
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              if (error) setError('');
            }}
            placeholder="ALL-2026-004817"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            disabled={busy}
            aria-invalid={!!error}
            aria-describedby="vf-hint vf-msg"
            className="h-12 text-base"
          />
          <Button type="submit" size="lg" disabled={busy} aria-busy={busy} className="max-[559px]:w-full min-[560px]:shrink-0">
            {phase === 'checking' ? (<><Loader2 className="animate-spin" aria-hidden="true" />Checking&hellip;</>)
              : phase === 'found' ? (<><Loader2 className="animate-spin" aria-hidden="true" />Opening&hellip;</>)
              : 'Check certificate'}
          </Button>
        </div>
        <div id="vf-msg" aria-live="polite">
          {error && (
            <p className="mt-2 flex items-start gap-1.5 text-sm font-semibold leading-snug text-danger">
              <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </p>
          )}
        </div>
        <p id="vf-hint" className="mt-2.5 text-[13px] leading-normal text-subtle">
          It starts with ALL, followed by the year and six digits. Capital letters and dashes are optional. You can also paste the full verify link.
        </p>
      </form>

      <div aria-live="polite">
        {phase === 'notfound' && (
          <div className="mt-5 flex items-start gap-3.5 rounded-2xl bg-warning-bg p-[18px]">
            <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-[11px] bg-white text-warning-text"><CircleHelp className="size-[18px]" /></span>
            <div className="min-w-0 text-warning-text">
              <div className="text-base font-extrabold">No certificate found for {checked}</div>
              <p className="mt-1.5 text-sm leading-relaxed">Check the number matches the certificate exactly. Look out for 0 (zero) and O (the letter), and 1 and I.</p>
              <p className="mt-2 text-sm leading-relaxed">
                Still not right? <Link href="/contact" className="font-bold underline">Contact us</Link> and we&rsquo;ll look into it.
              </p>
            </div>
          </div>
        )}
        {phase === 'found' && (
          <div className={cn('mt-5 flex items-center gap-3.5 rounded-2xl bg-mint p-[18px] text-success-text')}>
            <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-[11px] bg-white"><Check className="size-[18px]" strokeWidth={3} /></span>
            <div className="min-w-0 flex-1">
              <div className="text-base font-extrabold">Certificate found</div>
              <div className="mt-0.5 text-sm">Taking you to the result for {checked}.</div>
            </div>
            <Link href={`/certificates/verify/${encodeURIComponent(checked)}`} className="shrink-0 text-sm font-bold underline">Go now</Link>
          </div>
        )}
      </div>
    </div>
  );
}
