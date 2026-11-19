'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Check } from 'lucide-react';
import { toast } from 'sonner';
import { z } from 'zod';
import { apiPost } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

const schema = z.object({
  email: z.string().email('Please enter a valid email address'),
});

type FormData = z.infer<typeof schema>;

const fieldClassName = 'h-auto rounded-xl border-[1.5px] border-border-strong px-3.5 py-3 text-[15px]';

export default function ForgotPasswordForm() {
  const [isSent, setIsSent] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<FormData>({
    resolver: zodResolver(schema),
  });

  const onSubmit = async (data: FormData) => {
    setIsLoading(true);
    try {
      await apiPost('/api/auth/forgot-password', { email: data.email });
      setIsSent(true);
    } catch {
      toast.error('Failed to send reset link. Please check your connection and try again.', { duration: 6000 });
    } finally {
      setIsLoading(false);
    }
  };

  const handleResend = () => {
    setIsSent(false);
    reset();
  };

  if (isSent) {
    return (
      <div>
        <div className="bg-mint rounded-[24px] p-7">
          <span className="size-12 rounded-2xl bg-white grid place-items-center text-success-text">
            <Check className="h-5 w-5" strokeWidth={3} />
          </span>
          <h1 className="mt-[18px] text-[30px] leading-tight tracking-[-0.03em] font-extrabold">
            Check your inbox
          </h1>
          <p className="mt-2 text-[15px] leading-relaxed text-[#2F4A3B]">
            If an account exists for that email, we&apos;ve sent a reset link. It expires in 1 hour.
          </p>
        </div>
        <p className="mt-4 text-center text-sm text-body">
          Didn&apos;t get it?{' '}
          <button type="button" onClick={handleResend} className="text-accent font-bold hover:underline">
            Resend email
          </button>
        </p>
      </div>
    );
  }

  return (
    <div>
      <Link href="/login" className="inline-block py-2 text-sm font-semibold text-body hover:text-ink transition-colors">
        ‹ Back to sign in
      </Link>
      <h1 className="mt-[18px] text-[40px] leading-tight tracking-[-0.035em] font-extrabold">
        Forgot your password?
      </h1>
      <p className="mt-2.5 text-base leading-relaxed text-body">
        Enter the email you signed up with and we&apos;ll send you a link to reset it.
      </p>

      <form onSubmit={handleSubmit(onSubmit)} className="mt-7" noValidate>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="email" className="text-sm font-semibold text-ink">
            Email
          </Label>
          <Input
            id="email"
            type="email"
            placeholder="you@example.com"
            autoComplete="email"
            className={fieldClassName}
            {...register('email')}
          />
          {errors.email && <p className="text-xs text-danger">{errors.email.message}</p>}
        </div>

        <Button type="submit" variant="primary" size="lg" className="w-full mt-[22px] text-base" disabled={isLoading}>
          {isLoading ? 'Sending…' : 'Send reset link'}
        </Button>
      </form>
    </div>
  );
}
