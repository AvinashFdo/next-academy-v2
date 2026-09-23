'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { motion, AnimatePresence, type Variants } from 'framer-motion';
import { Eye, EyeOff, XCircle, CheckCircle } from 'lucide-react';
import { toast } from 'sonner';
import { z } from 'zod';
import axios from 'axios';
import { passwordSchema } from '@/lib/validations';
import { apiPost } from '@/lib/api';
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

type StrengthLevel = 'weak' | 'fair' | 'strong' | null;

function getStrength(pw: string): { level: StrengthLevel; width: string; color: string; label: string } {
  if (!pw) return { level: null, width: '0%', color: '', label: '' };
  if (pw.length < 8) return { level: 'weak', width: '33%', color: 'bg-red-500', label: 'Weak' };
  const hasUpper = /[A-Z]/.test(pw);
  const hasNumber = /[0-9]/.test(pw);
  if (hasUpper && hasNumber) return { level: 'strong', width: '100%', color: 'bg-green-500', label: 'Strong' };
  return { level: 'fair', width: '66%', color: 'bg-amber-500', label: 'Fair' };
}

const labelColorMap: Record<string, string> = {
  Weak: 'text-red-500',
  Fair: 'text-amber-500',
  Strong: 'text-green-500',
};

const fadeSlide: Variants = {
  hidden: { opacity: 0, y: 12 },
  show: { opacity: 1, y: 0, transition: { duration: 0.35 } },
  exit: { opacity: 0, y: -12, transition: { duration: 0.2 } },
};

const stagger: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.08 } },
};

const item: Variants = {
  hidden: { opacity: 0, y: 16 },
  show: { opacity: 1, y: 0, transition: { duration: 0.3 } },
};

interface Props {
  token?: string;
}

export default function ResetPasswordForm({ token }: Props) {
  const [isSuccess, setIsSuccess] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const {
    register,
    handleSubmit,
    control,
    formState: { errors },
  } = useForm<FormData>({ resolver: zodResolver(schema) });

  const passwordValue = useWatch({ control, name: 'password' }) ?? '';
  const strength = getStrength(passwordValue);

  // State 1 — no token
  if (!token) {
    return (
      <motion.div variants={stagger} initial="hidden" animate="show" className="space-y-6">
        <motion.div variants={item} className="space-y-4">
          <XCircle className="h-12 w-12 text-red-500" />
          <div className="space-y-1">
            <h1 className="text-3xl font-bold tracking-tight text-brand-navy">Invalid reset link</h1>
            <p className="text-sm text-slate-400">
              This reset link is invalid or has already been used.
            </p>
          </div>
        </motion.div>
        <motion.div variants={item}>
          <Link
            href="/forgot-password"
            className="text-sm font-medium text-brand-blue hover:underline"
          >
            Request a new reset link
          </Link>
        </motion.div>
      </motion.div>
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
      } else {
        toast.error('Something went wrong. Please try again.', { duration: 6000 });
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AnimatePresence mode="wait">
      {isSuccess ? (
        // State 3 — success
        <motion.div
          key="success"
          variants={fadeSlide}
          initial="hidden"
          animate="show"
          exit="exit"
          className="space-y-6"
        >
          <div className="space-y-4">
            <CheckCircle className="h-12 w-12 text-green-500" />
            <div className="space-y-1">
              <h1 className="text-3xl font-bold tracking-tight text-brand-navy">Password updated!</h1>
              <p className="text-sm text-slate-400">Your password has been reset successfully.</p>
            </div>
          </div>
          <Link
            href="/login"
            className={cn(buttonVariants(), 'w-full bg-brand-blue hover:bg-brand-blue-vivid text-white font-semibold')}
          >
            Sign in to your account
          </Link>
        </motion.div>
      ) : (
        // State 2 — form
        <motion.div
          key="form"
          variants={stagger}
          initial="hidden"
          animate="show"
          exit="exit"
          className="space-y-6"
        >
          <motion.div variants={item} className="space-y-1">
            <h1 className="text-3xl font-bold tracking-tight text-brand-navy">Set new password</h1>
            <p className="text-sm text-slate-400">Choose a strong password for your account</p>
          </motion.div>

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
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
                <div className="flex items-center gap-2 pt-0.5">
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
              )}

              {errors.password && (
                <p className="text-xs text-red-500">{errors.password.message}</p>
              )}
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
            <motion.div variants={item}>
              <Button
                type="submit"
                className="w-full bg-brand-blue hover:bg-brand-blue-vivid text-white font-semibold"
                disabled={isLoading}
              >
                {isLoading ? 'Resetting...' : 'Reset password'}
              </Button>
            </motion.div>
          </form>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
