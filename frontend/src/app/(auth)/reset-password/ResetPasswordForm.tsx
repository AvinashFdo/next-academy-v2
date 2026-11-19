'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Eye, EyeOff, XCircle, Check, Circle } from 'lucide-react';
import { toast } from 'sonner';
import { z } from 'zod';
import axios from 'axios';
import { passwordSchema } from '@/lib/validations';
import { apiGet, apiPost } from '@/lib/api';
import LoadingSpinner from '@/components/common/LoadingSpinner';
import { cn } from '@/lib/utils';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

const schema = z
  .object({
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

type FormData = z.infer<typeof schema>;

const fieldClassName = 'h-auto rounded-xl border-[1.5px] border-border-strong px-3.5 py-3 text-[15px]';

interface Props {
  token?: string;
}

export default function ResetPasswordForm({ token }: Props) {
  const [isSuccess, setIsSuccess] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  // A link is single-use and expires: ask the server before showing the form.
  const [linkState, setLinkState] = useState<'checking' | 'valid' | 'invalid'>(token ? 'checking' : 'invalid');

  useEffect(() => {
    if (!token) return;
    let active = true;
    apiGet<{ valid: boolean }>(`/api/auth/reset-password/validate?token=${encodeURIComponent(token)}`)
      .then((res) => active && setLinkState(res.data.valid ? 'valid' : 'invalid'))
      // If the check itself fails, show the form: submitting still enforces the rule.
      .catch(() => active && setLinkState('valid'));
    return () => { active = false; };
  }, [token]);

  const {
    register,
    handleSubmit,
    control,
    formState: { errors },
  } = useForm<FormData>({ resolver: zodResolver(schema) });

  const passwordValue = useWatch({ control, name: 'password' }) ?? '';
  const confirmValue = useWatch({ control, name: 'confirmPassword' }) ?? '';

  const requirements = [
    { met: passwordValue.length >= 8, label: 'At least 8 characters' },
    { met: /[A-Z]/.test(passwordValue), label: 'One uppercase letter' },
    { met: /[0-9]/.test(passwordValue), label: 'One number' },
    { met: !!passwordValue && passwordValue === confirmValue, label: 'Passwords match' },
  ];

  if (linkState === 'checking') return <LoadingSpinner />;

  // No token, or a token that is used, replaced or expired (not shown after a successful reset on this page)
  if (linkState === 'invalid' && !isSuccess) {
    return (
      <div>
        <XCircle className="h-12 w-12 text-danger" />
        <h1 className="mt-4 text-[40px] leading-tight tracking-[-0.035em] font-extrabold">Link expired</h1>
        <p className="mt-2.5 text-base text-body">
          This link has expired or has already been used.
        </p>
        <Link href="/forgot-password" className="mt-3 inline-block py-2 text-sm font-bold text-accent hover:underline">
          Request a new reset link
        </Link>
      </div>
    );
  }

  const onSubmit = async (data: FormData) => {
    setIsLoading(true);
    try {
      await apiPost('/api/auth/reset-password', { token, password: data.password });
      setIsSuccess(true);
    } catch (err: unknown) {
      if (axios.isAxiosError(err) && err.response?.data?.error) {
        toast.error(err.response.data.error, { duration: 6000 });
        // The link was used or expired while the form was open.
        if (err.response.status === 400 && /expired|already been used/i.test(err.response.data.error)) setLinkState('invalid');
      } else {
        toast.error('Something went wrong. Please try again.', { duration: 6000 });
      }
    } finally {
      setIsLoading(false);
    }
  };

  if (isSuccess) {
    return (
      <div>
        <div className="bg-mint rounded-[24px] p-7">
          <span className="size-12 rounded-2xl bg-white grid place-items-center text-success-text">
            <Check className="h-5 w-5" strokeWidth={3} />
          </span>
          <h1 className="mt-[18px] text-[30px] leading-tight tracking-[-0.03em] font-extrabold">
            Password updated!
          </h1>
          <p className="mt-2 text-[15px] leading-relaxed text-[#2F4A3B]">
            Your password has been reset successfully.
          </p>
        </div>
        <Link
          href="/login"
          className={cn(buttonVariants({ variant: 'primary', size: 'lg' }), 'w-full mt-5 text-base')}
        >
          Sign in to your account
        </Link>
      </div>
    );
  }

  return (
    <div>
      <h1 className="text-[40px] leading-tight tracking-[-0.035em] font-extrabold">Choose a new password</h1>
      <p className="mt-2.5 text-base text-body">Make it something you haven&apos;t used before.</p>

      <form onSubmit={handleSubmit(onSubmit)} className="mt-7" noValidate>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="password" className="text-sm font-semibold text-ink">
              New password
            </Label>
            <div className="relative">
              <Input
                id="password"
                type={showPassword ? 'text' : 'password'}
                placeholder="Min. 8 characters"
                autoComplete="new-password"
                className={`${fieldClassName} pr-10`}
                {...register('password')}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-1 top-1/2 -translate-y-1/2 size-10 grid place-items-center text-faint hover:text-ink transition-colors"
                tabIndex={-1}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {errors.password && <p className="text-xs text-danger">{errors.password.message}</p>}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="confirmPassword" className="text-sm font-semibold text-ink">
              Confirm password
            </Label>
            <div className="relative">
              <Input
                id="confirmPassword"
                type={showConfirm ? 'text' : 'password'}
                placeholder="Repeat password"
                autoComplete="new-password"
                className={`${fieldClassName} pr-10`}
                {...register('confirmPassword')}
              />
              <button
                type="button"
                onClick={() => setShowConfirm((v) => !v)}
                className="absolute right-1 top-1/2 -translate-y-1/2 size-10 grid place-items-center text-faint hover:text-ink transition-colors"
                tabIndex={-1}
                aria-label={showConfirm ? 'Hide password' : 'Show password'}
              >
                {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {errors.confirmPassword && (
              <p className="text-xs text-danger">{errors.confirmPassword.message}</p>
            )}
          </div>
        </div>

        <div className="mt-4 bg-header rounded-2xl px-4 py-3.5 flex flex-col gap-2 text-sm text-body">
          {requirements.map((r) => (
            <div key={r.label} className="flex items-center gap-2">
              {r.met ? (
                <Check className="h-4 w-4 text-success-text shrink-0" strokeWidth={3} />
              ) : (
                <Circle className="h-4 w-4 text-faint shrink-0" strokeWidth={3} />
              )}
              {r.label}
            </div>
          ))}
        </div>

        <Button type="submit" variant="primary" size="lg" className="w-full mt-[22px] text-base" disabled={isLoading}>
          {isLoading ? 'Updating…' : 'Update password'}
        </Button>
      </form>
    </div>
  );
}
