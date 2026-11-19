'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Eye, EyeOff, AlertCircle } from 'lucide-react';
import axios from 'axios';
import { apiPost } from '@/lib/api';
import { setAuth, type StoredUser } from '@/lib/auth';
import { getSafeRedirectFromLocation, withRedirect } from '@/lib/redirect';
import { loginSchema, type LoginFormData } from '@/lib/validations';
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

export default function LoginForm() {
  const router = useRouter();
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<LoginFormData>({
    resolver: zodResolver(loginSchema),
  });

  // Merge react-hook-form's own onChange with clearing the banner error, so
  // typing again after a failed attempt dismisses it instead of leaving a
  // stale error next to input the user has already corrected.
  const emailField = register('email');
  const passwordField = register('password');
  const handleEmailChange: typeof emailField.onChange = (e) => {
    if (formError) setFormError(null);
    return emailField.onChange(e);
  };
  const handlePasswordChange: typeof passwordField.onChange = (e) => {
    if (formError) setFormError(null);
    return passwordField.onChange(e);
  };

  const redirectByRole = (role: string) => {
    if (role === 'ADMIN') router.push('/admin/dashboard');
    else if (role === 'FINANCE') router.push('/finance/dashboard');
    else router.push('/learner/dashboard');
  };

  const onSubmit = async (data: LoginFormData) => {
    setIsLoading(true);
    setFormError(null);
    try {
      const res = await apiPost<AuthResponse>('/api/auth/login', data);
      const { user, token } = res.data;
      setAuth(token, user);

      // Only same-site relative paths (no // or / open redirects).
      const redirect = getSafeRedirectFromLocation();
      if (redirect) {
        router.push(redirect);
      } else {
        redirectByRole(user.role);
      }
    } catch (err: unknown) {
      // Keep the email filled in so the user doesn't have to retype it, but
      // clear the password — standard practice after a failed attempt.
      setValue('password', '');
      if (axios.isAxiosError(err) && err.response?.data?.error) {
        setFormError(err.response.data.error);
      } else {
        setFormError('Invalid email or password. Please try again.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div>
      <h1 className="text-[40px] leading-tight tracking-[-0.035em] font-extrabold">Welcome back</h1>
      <p className="mt-2.5 text-base text-body">Sign in to pick up where you left off.</p>

      {GOOGLE_CONFIGURED && (
        <>
          <div className="mt-7">
            <GoogleLoginButton />
          </div>
          <div className="flex items-center gap-3 my-[22px] text-[13px] text-faint">
            <span className="flex-1 h-px bg-border" />
            or sign in with email
            <span className="flex-1 h-px bg-border" />
          </div>
        </>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className={GOOGLE_CONFIGURED ? '' : 'mt-7'} noValidate>
        <div className="flex flex-col gap-4">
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
              {...emailField}
              onChange={handleEmailChange}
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
                placeholder="••••••••"
                className={`${fieldClassName} pr-10`}
                autoComplete="current-password"
                {...passwordField}
                onChange={handlePasswordChange}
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
        </div>

        <div className="flex justify-between items-center mt-3.5 text-sm">
          <label className="flex items-center gap-2 text-body py-2">
            <Checkbox />
            Remember me
          </label>
          <Link href="/forgot-password" className="text-accent font-semibold hover:underline py-2">
            Forgot password?
          </Link>
        </div>

        {formError && (
          <div className="flex items-start gap-2 rounded-xl bg-danger-bg border border-danger/20 px-4 py-3 text-sm text-danger mt-4">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            {formError}
          </div>
        )}

        <Button type="submit" variant="primary" size="lg" className="w-full mt-[22px] text-base" disabled={isLoading}>
          {isLoading ? 'Signing in…' : 'Sign in'}
        </Button>
      </form>

      <p className="mt-[22px] text-center text-sm text-body">
        New to Altitude Learning Lab?{' '}
        <Link
          href="/register"
          className="text-accent font-bold hover:underline"
          onClick={(e) => {
            // Keep a pending ?redirect= (e.g. back to checkout) across the switch.
            const redirect = getSafeRedirectFromLocation();
            if (redirect) {
              e.preventDefault();
              router.push(withRedirect('/register', redirect));
            }
          }}
        >
          Create an account
        </Link>
      </p>
    </div>
  );
}
