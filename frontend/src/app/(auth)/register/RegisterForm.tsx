'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { motion, type Variants } from 'framer-motion';
import { Eye, EyeOff } from 'lucide-react';
import { toast } from 'sonner';
import axios from 'axios';
import { apiPost } from '@/lib/api';
import { setAuth, type StoredUser } from '@/lib/auth';
import { registerSchema, type RegisterFormData } from '@/lib/validations';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import GoogleLoginButton from '../login/GoogleLoginButton';

const GOOGLE_CONFIGURED = !!process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;

interface AuthResponse {
  message: string;
  user: StoredUser;
  token: string;
}

type StrengthLevel = 'weak' | 'fair' | 'strong' | null;

function getStrength(password: string): { level: StrengthLevel; width: string; color: string; label: string } {
  if (!password) return { level: null, width: '0%', color: '', label: '' };
  if (password.length < 8) return { level: 'weak', width: '33%', color: 'bg-red-500', label: 'Weak' };
  const hasUpper = /[A-Z]/.test(password);
  const hasNumber = /[0-9]/.test(password);
  if (hasUpper && hasNumber) return { level: 'strong', width: '100%', color: 'bg-green-500', label: 'Strong' };
  return { level: 'fair', width: '66%', color: 'bg-amber-500', label: 'Fair' };
}

const labelColorMap: Record<string, string> = {
  Weak: 'text-red-500',
  Fair: 'text-amber-500',
  Strong: 'text-green-500',
};

const container: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.07 } },
};

const item: Variants = {
  hidden: { opacity: 0, y: 16 },
  show: { opacity: 1, y: 0, transition: { duration: 0.3 } },
};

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
  const strength = getStrength(passwordValue);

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

      const searchParams = new URLSearchParams(window.location.search);
      const redirect = searchParams.get('redirect');
      if (redirect && redirect.startsWith('/')) {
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
    <motion.div variants={container} initial="hidden" animate="show" className="space-y-6">
      {/* Header */}
      <motion.div variants={item} className="space-y-1">
        <h1 className="text-3xl font-bold tracking-tight text-brand-navy">Start learning today</h1>
        <p className="text-sm text-slate-400">Create your free account</p>
      </motion.div>

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        {/* Full name */}
        <motion.div variants={item} className="space-y-1.5">
          <Label htmlFor="name" className="text-sm font-medium text-brand-navy">
            Full name
          </Label>
          <Input
            id="name"
            type="text"
            placeholder="John Smith"
            autoComplete="name"
            {...register('name')}
          />
          {errors.name && <p className="text-xs text-red-500">{errors.name.message}</p>}
        </motion.div>

        {/* Email */}
        <motion.div variants={item} className="space-y-1.5">
          <Label htmlFor="email" className="text-sm font-medium text-brand-navy">
            Email
          </Label>
          <Input
            id="email"
            type="email"
            placeholder="you@example.com"
            autoComplete="email"
            {...register('email')}
          />
          {errors.email && <p className="text-xs text-red-500">{errors.email.message}</p>}
        </motion.div>

        {/* Password */}
        <motion.div variants={item} className="space-y-1.5">
          <Label htmlFor="password" className="text-sm font-medium text-brand-navy">
            Password
          </Label>
          <div className="relative">
            <Input
              id="password"
              type={showPassword ? 'text' : 'password'}
              className="pr-10"
              autoComplete="new-password"
              {...register('password')}
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition-colors"
              tabIndex={-1}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>

          {/* Strength indicator */}
          {passwordValue && (
            <div className="space-y-1 pt-0.5">
              <div className="flex items-center gap-2">
                <div className="flex-1 h-1 rounded-full bg-slate-200 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${strength.color}`}
                    style={{ width: strength.width }}
                  />
                </div>
                <span className={`text-xs font-medium shrink-0 ${labelColorMap[strength.label] ?? ''}`}>
                  {strength.label}
                </span>
              </div>
            </div>
          )}

          {errors.password && <p className="text-xs text-red-500">{errors.password.message}</p>}
        </motion.div>

        {/* Confirm password */}
        <motion.div variants={item} className="space-y-1.5">
          <Label htmlFor="confirmPassword" className="text-sm font-medium text-brand-navy">
            Confirm password
          </Label>
          <div className="relative">
            <Input
              id="confirmPassword"
              type={showConfirm ? 'text' : 'password'}
              className="pr-10"
              autoComplete="new-password"
              {...register('confirmPassword')}
            />
            <button
              type="button"
              onClick={() => setShowConfirm((v) => !v)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition-colors"
              tabIndex={-1}
              aria-label={showConfirm ? 'Hide password' : 'Show password'}
            >
              {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          {errors.confirmPassword && (
            <p className="text-xs text-red-500">{errors.confirmPassword.message}</p>
          )}
        </motion.div>

        {/* Submit */}
        <motion.div variants={item} className="pt-1">
          <Button
            type="submit"
            className="w-full bg-brand-blue hover:bg-brand-blue-vivid text-white font-semibold"
            disabled={isLoading}
          >
            {isLoading ? 'Creating account...' : 'Create account'}
          </Button>
          <p className="mt-3 text-center text-xs text-slate-400">
            By creating an account, you agree to our Terms of Service and Privacy Policy
          </p>
        </motion.div>
      </form>

      {/* Divider + Google */}
      {GOOGLE_CONFIGURED && (
        <>
          <motion.div variants={item} className="relative">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-slate-200" />
            </div>
            <div className="relative flex justify-center text-xs">
              <span className="bg-white px-3 text-slate-400">or</span>
            </div>
          </motion.div>

          <motion.div variants={item}>
            <GoogleLoginButton />
          </motion.div>
        </>
      )}

      {/* Sign in link */}
      <motion.div variants={item} className="text-center text-sm text-slate-500">
        Already have an account?{' '}
        <Link href="/login" className="font-medium text-brand-blue hover:underline">
          Sign in
        </Link>
      </motion.div>
    </motion.div>
  );
}
