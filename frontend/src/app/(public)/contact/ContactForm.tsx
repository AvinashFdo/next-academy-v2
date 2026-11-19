'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Check, CircleAlert, Loader2 } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { apiPost } from '@/lib/api';
import { getUser } from '@/lib/auth';
import { cn } from '@/lib/utils';

const TOPICS = ['A course', 'My account or signing in', 'Payments and receipts', 'Certificates', 'Something else'];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MESSAGE_MIN = 20;
const MESSAGE_MAX = 2000;

type Field = 'name' | 'email' | 'topic' | 'message';
type Errors = Partial<Record<Field, string>>;
type Phase = 'form' | 'sending' | 'failed' | 'sent';

function validate(v: { name: string; email: string; topic: string; message: string }): Errors {
  const e: Errors = {};
  if (!v.name.trim()) e.name = 'Enter your name.';
  if (!v.email.trim()) e.email = 'Enter your email address.';
  else if (!EMAIL_RE.test(v.email.trim())) e.email = 'Enter an email address like name@example.com.';
  if (!v.topic) e.topic = 'Choose a topic.';
  if (v.message.trim().length < MESSAGE_MIN) e.message = `Your message needs at least ${MESSAGE_MIN} characters.`;
  return e;
}

function FieldError({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <p id={id} className="mt-1.5 flex items-start gap-1.5 text-[13px] font-semibold leading-snug text-danger">
      <CircleAlert className="mt-px size-3.5 shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}

export default function ContactForm({ supportEmail }: { supportEmail: string }) {
  const [values, setValues] = useState({ name: '', email: '', topic: '', message: '' });
  const [website, setWebsite] = useState(''); // honeypot: real visitors never see it
  const [errors, setErrors] = useState<Errors>({});
  const [phase, setPhase] = useState<Phase>('form');
  const [failure, setFailure] = useState('');
  const [reference, setReference] = useState('');
  const [sent, setSent] = useState({ first: '', email: '', topic: '' });
  const errorBanner = useRef<HTMLDivElement>(null);
  const successHeading = useRef<HTMLHeadingElement>(null);

  // Prefill name and email for a signed-in visitor (the session lives in localStorage).
  useEffect(() => {
    const user = getUser();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (user) setValues((v) => ({ ...v, name: v.name || user.name, email: v.email || user.email }));
  }, []);

  const errorCount = Object.keys(errors).length;
  useEffect(() => {
    if (errorCount > 0 && phase === 'form') errorBanner.current?.focus();
  }, [errorCount, phase]);
  useEffect(() => {
    if (phase === 'sent') successHeading.current?.focus();
  }, [phase]);

  const set = (field: Field, value: string) => {
    const next = { ...values, [field]: value };
    setValues(next);
    // Validate on submit only, then re-validate a field as it changes.
    if (errors[field]) {
      const again = validate(next)[field];
      setErrors((prev) => {
        const copy = { ...prev };
        if (again) copy[field] = again;
        else delete copy[field];
        return copy;
      });
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (phase === 'sending') return;
    const found = validate(values);
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setPhase('sending');
    setFailure('');
    try {
      const res = await apiPost<{ reference: string }>('/api/contact', {
        name: values.name.trim(),
        email: values.email.trim(),
        topic: values.topic,
        message: values.message.trim(),
        website,
      });
      setReference(res.data.reference);
      setSent({ first: values.name.trim().split(/\s+/)[0] || 'there', email: values.email.trim(), topic: values.topic });
      setPhase('sent');
    } catch (err) {
      const response = (err as { response?: { status?: number; data?: { fields?: Errors } } })?.response;
      if (response?.status === 400 && response.data?.fields) {
        setErrors(response.data.fields);
        setPhase('form');
        return;
      }
      setFailure(
        response?.status === 429
          ? `You've sent a few messages recently. Please try again later, or email us at ${supportEmail}. Your message is still here.`
          : `Please try again in a moment, or email us at ${supportEmail}. Your message is still here.`
      );
      setPhase('failed');
    }
  };

  const reset = () => {
    setValues((v) => ({ ...v, topic: '', message: '' }));
    setErrors({});
    setPhase('form');
  };

  const sending = phase === 'sending';
  const card = 'rounded-frame border border-border bg-white p-5 shadow-modal sm:p-8';

  if (phase === 'sent') {
    return (
      <div className={card} role="status">
        <div className="flex flex-col items-start py-3">
          <span aria-hidden="true" className="grid size-14 place-items-center rounded-2xl bg-mint text-success-text"><Check className="size-6" strokeWidth={3} /></span>
          <h2 ref={successHeading} tabIndex={-1} className="mt-[18px] text-[28px] font-extrabold tracking-[-0.02em] outline-none">
            Thanks, {sent.first}. We&rsquo;ve got your message.
          </h2>
          <p className="mt-2.5 max-w-[520px] text-base leading-relaxed text-body">
            We&rsquo;ve sent a copy to <b className="text-ink">{sent.email}</b>. Our team replies within 1 working day, Monday to Friday.
          </p>
          <dl className="mt-[18px] grid grid-cols-[auto_minmax(0,1fr)] gap-x-[18px] gap-y-1.5 rounded-[14px] bg-off px-4 py-3.5 text-sm">
            <dt className="text-subtle">Reference</dt>
            <dd className="font-extrabold tabular-nums">{reference}</dd>
            <dt className="text-subtle">Topic</dt>
            <dd className="font-semibold">{sent.topic}</dd>
          </dl>
          <div className="mt-6 flex flex-wrap gap-3 max-sm:w-full max-sm:[&>*]:flex-1 max-sm:[&>*]:basis-full">
            <Button type="button" variant="outline" onClick={reset}>Send another message</Button>
            <Link href="/catalog" className={buttonVariants({ variant: 'primary' })}>Browse all courses</Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={card}>
      <form noValidate onSubmit={submit}>
        <h2 className="text-[22px] font-extrabold tracking-[-0.02em]">Send us a message</h2>
        <p className="mt-1.5 text-sm text-subtle">All fields are required.</p>

        {errorCount > 0 && (
          <div ref={errorBanner} tabIndex={-1} role="alert" className="mt-[18px] flex items-start gap-3 rounded-[14px] bg-danger-bg px-4 py-3.5 outline-none">
            <CircleAlert className="mt-0.5 size-5 shrink-0 text-danger" aria-hidden="true" />
            <div className="text-sm leading-normal text-danger">
              <b>{errorCount === 1 ? 'There is 1 problem with your message.' : `There are ${errorCount} problems with your message.`}</b>
              <br />Check the highlighted fields below.
            </div>
          </div>
        )}
        {phase === 'failed' && (
          <div role="alert" className="mt-[18px] flex items-start gap-3 rounded-[14px] bg-danger-bg px-4 py-3.5">
            <CircleAlert className="mt-0.5 size-5 shrink-0 text-danger" aria-hidden="true" />
            <div className="text-sm leading-normal text-danger">
              <b>We couldn&rsquo;t send your message.</b>
              <br />{failure}
            </div>
          </div>
        )}

        <div className="mt-5 grid gap-4 min-[560px]:grid-cols-2">
          <div>
            <label htmlFor="ct-name" className="mb-1.5 block text-sm font-bold">Your name</label>
            <Input id="ct-name" name="name" autoComplete="name" maxLength={100} value={values.name} disabled={sending} onChange={(e) => set('name', e.target.value)}
              aria-invalid={!!errors.name} aria-describedby={errors.name ? 'ct-name-err' : undefined} className="text-base" />
            {errors.name && <FieldError id="ct-name-err">{errors.name}</FieldError>}
          </div>
          <div>
            <label htmlFor="ct-email" className="mb-1.5 block text-sm font-bold">Email address</label>
            <Input id="ct-email" name="email" type="email" autoComplete="email" maxLength={254} value={values.email} disabled={sending} onChange={(e) => set('email', e.target.value)}
              aria-invalid={!!errors.email} aria-describedby={errors.email ? 'ct-email-err' : undefined} className="text-base" />
            {errors.email && <FieldError id="ct-email-err">{errors.email}</FieldError>}
          </div>
        </div>

        <div className="mt-4">
          <label htmlFor="ct-topic" className="mb-1.5 block text-sm font-bold">What&rsquo;s it about?</label>
          <select
            id="ct-topic"
            name="topic"
            value={values.topic}
            disabled={sending}
            onChange={(e) => set('topic', e.target.value)}
            aria-invalid={!!errors.topic}
            aria-describedby={errors.topic ? 'ct-topic-err' : undefined}
            className={cn(
              'box-border h-10 w-full appearance-none rounded-control border bg-white bg-[length:12px_8px] bg-[position:right_14px_center] bg-no-repeat pl-3 pr-9 text-base font-medium outline-none transition-colors focus-visible:border-accent focus-visible:ring-3 focus-visible:ring-accent/20 disabled:opacity-50',
              "bg-[url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='8' viewBox='0 0 12 8'%3E%3Cpath d='M1 1.5l5 5 5-5' fill='none' stroke='%23394152' stroke-width='1.8' stroke-linecap='round'/%3E%3C/svg%3E\")]",
              values.topic ? 'text-ink' : 'text-faint',
              errors.topic ? 'border-danger ring-3 ring-danger/20' : 'border-border-strong'
            )}
          >
            <option value="">Choose a topic</option>
            {TOPICS.map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
          {errors.topic && <FieldError id="ct-topic-err">{errors.topic}</FieldError>}
        </div>

        <div className="mt-4">
          <label htmlFor="ct-msg" className="mb-1.5 block text-sm font-bold">Your message</label>
          <Textarea id="ct-msg" name="message" rows={6} maxLength={MESSAGE_MAX} value={values.message} disabled={sending} onChange={(e) => set('message', e.target.value)}
            aria-invalid={!!errors.message} aria-describedby={errors.message ? 'ct-msg-err ct-msg-count' : 'ct-msg-count'}
            placeholder="Tell us what you need help with. If it's about a course or payment, include the course name or order reference."
            className="min-h-[148px] resize-y py-2.5 text-base leading-relaxed" />
          <div className="mt-1.5 flex justify-between gap-3">
            <div className="min-w-0">{errors.message && <FieldError id="ct-msg-err">{errors.message}</FieldError>}</div>
            <div id="ct-msg-count" className="shrink-0 text-[13px] tabular-nums text-subtle">{values.message.length} / {MESSAGE_MAX}</div>
          </div>
        </div>

        {/* Honeypot: hidden from people and from assistive technology. */}
        <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
          <label>
            Leave this field empty
            <input type="text" name="website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
          </label>
        </div>

        <div className="mt-[22px] flex flex-wrap items-center justify-between gap-4 border-t border-hairline pt-5 max-[559px]:[&>button]:w-full">
          <p className="max-w-[340px] text-[13px] leading-normal text-subtle">
            We&rsquo;ll only use your details to reply to you. Read our <Link href="/privacy" className="font-bold text-accent hover:text-accent-hover">privacy policy</Link>.
          </p>
          <Button type="submit" disabled={sending} aria-busy={sending}>
            {sending ? (<><Loader2 className="animate-spin" aria-hidden="true" />Sending&hellip;</>) : 'Send message'}
          </Button>
        </div>
      </form>
    </div>
  );
}
