'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Eye, EyeOff } from 'lucide-react';
import { toast } from 'sonner';
import axios from 'axios';
import { apiPost } from '@/lib/api';
import { setAuth, type StoredUser } from '@/lib/auth';
import { getSafeRedirectFromLocation, withRedirect } from '@/lib/redirect';
import { registerSchema, type RegisterFormData } from '@/lib/validations';
import { Checkbox } from '@/components/ui/checkbox';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import GoogleLoginButton from '@/components/auth/GoogleLoginButton';

const GOOGLE_CONFIGURED = !!process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;

interface AuthResponse {
  message: string;
  user: StoredUser;
  token: string;
}

const fieldClassName = 'h-auto rounded-xl border-[1.5px] border-border-strong px-3.5 py-3 text-[15px]';

// Four independent checks (length, uppercase, number, symbol) — matches the
// passwordSchema minimum (length + uppercase + number = 3/4) so a password
// that just clears validation always shows "Good — add a symbol…", same as
// the mockup's example state.
function passwordScore(pw: string): number {
  let score = 0;
  if (pw.length >= 8) score++;
  if (/[A-Z]/.test(pw)) score++;
  if (/[0-9]/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  return score;
}

function scoreColor(score: number): string {
  if (score <= 1) return 'bg-danger';
  if (score === 2) return 'bg-star';
  return 'bg-success';
}

function scoreHint(score: number): string {
  if (score === 0) return '';
  if (score === 1) return 'Weak: add more characters, a number and a symbol';
  if (score === 2) return 'Fair: add an uppercase letter or a symbol';
  if (score === 3) return 'Good: add a symbol to make it stronger';
  return 'Strong password';
}

export default function RegisterForm() {
  const router = useRouter();
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const {
    register,
    handleSubmit,
    control,
    formState: { errors },
  } = useForm<RegisterFormData>({
    resolver: zodResolver(registerSchema),
  });

  const passwordValue = useWatch({ control, name: 'password' }) ?? '';
  const score = passwordScore(passwordValue);

  const onSubmit = async (data: RegisterFormData) => {
    setIsLoading(true);
    try {
      const res = await apiPost<AuthResponse>('/api/auth/register', {
        name: data.name,
        email: data.email,
        password: data.password,
      });
      const { user, token } = res.data;
      setAuth(token, user);

      // Only same-site relative paths (no // or / open redirects).
      const redirect = getSafeRedirectFromLocation();
      if (redirect) {
        router.push(redirect);
      } else {
        router.push('/learner/dashboard');
      }
    } catch (err: unknown) {
      if (axios.isAxiosError(err) && err.response?.data?.error) {
        toast.error(err.response.data.error, { duration: 6000 });
      } else {
        toast.error('Something went wrong. Please try again.', { duration: 6000 });
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div>
      <h1 className="text-[40px] leading-tight tracking-[-0.035em] font-extrabold">Create your account</h1>
      <p className="mt-2.5 text-base text-body">Start learning in under a minute.</p>

      {GOOGLE_CONFIGURED && (
        <>
          <div className="mt-7">
            <GoogleLoginButton label="Sign up with Google" />
          </div>
          <div className="flex items-center gap-3 my-[22px] text-[13px] text-faint">
            <span className="flex-1 h-px bg-border" />
            or use your email
            <span className="flex-1 h-px bg-border" />
          </div>
        </>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className={GOOGLE_CONFIGURED ? '' : 'mt-7'} noValidate>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="name" className="text-sm font-semibold text-ink">
              Full name
            </Label>
            <Input
              id="name"
              type="text"
              placeholder="John Smith"
              autoComplete="name"
              className={fieldClassName}
              {...register('name')}
            />
            {errors.name && <p className="text-xs text-danger">{errors.name.message}</p>}
          </div>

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

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="password" className="text-sm font-semibold text-ink">
              Password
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

            {passwordValue && (
              <>
                <div className="flex gap-1.5 mt-2.5">
                  {[0, 1, 2, 3].map((i) => (
                    <span
                      key={i}
                      className={`flex-1 h-[5px] rounded-full ${i < score ? scoreColor(score) : 'bg-border'}`}
                    />
                  ))}
                </div>
                <p className="text-[13px] text-subtle mt-1.5">{scoreHint(score)}</p>
              </>
            )}

            {errors.password && <p className="text-xs text-danger mt-1">{errors.password.message}</p>}
          </div>

          {/* Confirm password — not shown in the mockup, but the existing
              registerSchema requires and validates it (password-match
              refinement), so it's kept per "keep all existing auth logic
              and validation" in phase-5-learner.md. */}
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

        <label className="flex items-start gap-2.5 mt-4 text-sm text-body leading-[1.5]">
          <Checkbox required className="mt-0.5" />
          I agree to the Terms of Service and Privacy Policy
        </label>

        <Button type="submit" variant="primary" size="lg" className="w-full mt-[22px] text-base" disabled={isLoading}>
          {isLoading ? 'Creating account…' : 'Create account'}
        </Button>
      </form>

      <p className="mt-[22px] text-center text-sm text-body">
        Already have an account?{' '}
        <Link
          href="/login"
          className="text-accent font-bold hover:underline"
          onClick={(e) => {
            // Keep a pending ?redirect= (e.g. back to checkout) across the switch.
            const redirect = getSafeRedirectFromLocation();
            if (redirect) {
              e.preventDefault();
              router.push(withRedirect('/login', redirect));
            }
          }}
        >
          Sign in
        </Link>
      </p>
    </div>
  );
}
