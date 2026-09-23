'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { motion, type Variants } from 'framer-motion';
import { Eye, EyeOff } from 'lucide-react';
import { toast } from 'sonner';
import axios from 'axios';
import { apiPost } from '@/lib/api';
import { setAuth, type StoredUser } from '@/lib/auth';
import { loginSchema, type LoginFormData } from '@/lib/validations';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import GoogleLoginButton from './GoogleLoginButton';

const GOOGLE_CONFIGURED = !!process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;

interface AuthResponse {
  message: string;
  user: StoredUser;
  token: string;
}

const container: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.08 } },
};

const item: Variants = {
  hidden: { opacity: 0, y: 16 },
  show: { opacity: 1, y: 0, transition: { duration: 0.3 } },
};

export default function LoginForm() {
  const router = useRouter();
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginFormData>({
    resolver: zodResolver(loginSchema),
  });

  const redirectByRole = (role: string) => {
    if (role === 'ADMIN') router.push('/admin/dashboard');
    else if (role === 'FINANCE') router.push('/finance/dashboard');
    else router.push('/learner/dashboard');
  };

  const onSubmit = async (data: LoginFormData) => {
    setIsLoading(true);
    try {
      const res = await apiPost<AuthResponse>('/api/auth/login', data);
      const { user, token } = res.data;
      setAuth(token, user);

      const searchParams = new URLSearchParams(window.location.search);
      const redirect = searchParams.get('redirect');
      if (redirect && redirect.startsWith('/')) {
        router.push(redirect);
      } else {
        redirectByRole(user.role);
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
        <h1 className="text-3xl font-bold tracking-tight text-brand-navy">Welcome back</h1>
        <p className="text-sm text-slate-400">Sign in to continue learning</p>
      </motion.div>

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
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
          {errors.email && (
            <p className="text-xs text-red-500">{errors.email.message}</p>
          )}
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
              autoComplete="current-password"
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
          {errors.password && (
            <p className="text-xs text-red-500">{errors.password.message}</p>
          )}
          <div className="flex justify-end pt-0.5">
            <Link
              href="/forgot-password"
              className="text-xs font-medium text-brand-blue hover:underline"
            >
              Forgot password?
            </Link>
          </div>
        </motion.div>

        {/* Submit */}
        <motion.div variants={item}>
          <Button
            type="submit"
            className="w-full bg-brand-blue hover:bg-brand-blue-vivid text-white font-semibold"
            disabled={isLoading}
          >
            {isLoading ? 'Signing in...' : 'Sign in'}
          </Button>
        </motion.div>
      </form>

      {/* Divider + Google — only rendered when Google OAuth is configured */}
      {GOOGLE_CONFIGURED && (
        <>
          <motion.div variants={item} className="relative">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-slate-200" />
            </div>
            <div className="relative flex justify-center text-xs">
              <span className="bg-white px-3 text-slate-400">or continue with</span>
            </div>
          </motion.div>

          <motion.div variants={item}>
            <GoogleLoginButton />
          </motion.div>
        </>
      )}

      {/* Sign up link */}
      <motion.div variants={item} className="text-center text-sm text-slate-500">
        Don&apos;t have an account?{' '}
        <Link href="/register" className="font-medium text-brand-blue hover:underline">
          Sign up
        </Link>
      </motion.div>
    </motion.div>
  );
}
