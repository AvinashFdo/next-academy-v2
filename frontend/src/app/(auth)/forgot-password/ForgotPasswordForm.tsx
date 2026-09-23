'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { motion, AnimatePresence, type Variants } from 'framer-motion';
import { ArrowLeft, CheckCircle } from 'lucide-react';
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

export default function ForgotPasswordForm() {
  const [isSent, setIsSent] = useState(false);
  const [sentEmail, setSentEmail] = useState('');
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
      setSentEmail(data.email);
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

  return (
    <div className="space-y-6">
      <AnimatePresence mode="wait">
        {isSent ? (
          <motion.div
            key="sent"
            variants={fadeSlide}
            initial="hidden"
            animate="show"
            exit="exit"
            className="space-y-6"
          >
            {/* Success state */}
            <div className="space-y-4">
              <CheckCircle className="h-12 w-12 text-green-500" />
              <div className="space-y-1">
                <h1 className="text-3xl font-bold tracking-tight text-brand-navy">Check your email</h1>
                <p className="text-sm text-slate-400">
                  We sent a reset link to{' '}
                  <span className="font-semibold text-slate-700">{sentEmail}</span>
                </p>
              </div>
            </div>

            <div className="space-y-3">
              <p className="text-sm text-slate-500">
                Didn&apos;t receive it?{' '}
                <button
                  type="button"
                  onClick={handleResend}
                  className="font-medium text-brand-blue hover:underline"
                >
                  Resend
                </button>
              </p>

              <Link
                href="/login"
                className="flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-brand-navy transition-colors"
              >
                <ArrowLeft className="h-4 w-4" />
                Back to sign in
              </Link>
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="form"
            variants={stagger}
            initial="hidden"
            animate="show"
            exit="exit"
            className="space-y-6"
          >
            {/* Form state */}
            <motion.div variants={item} className="space-y-1">
              <h1 className="text-3xl font-bold tracking-tight text-brand-navy">Forgot your password?</h1>
              <p className="text-sm text-slate-400">
                Enter your email and we&apos;ll send you a reset link
              </p>
            </motion.div>

            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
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

              <motion.div variants={item}>
                <Button
                  type="submit"
                  className="w-full bg-brand-blue hover:bg-brand-blue-vivid text-white font-semibold"
                  disabled={isLoading}
                >
                  {isLoading ? 'Sending...' : 'Send reset link'}
                </Button>
              </motion.div>
            </form>

            <motion.div variants={item}>
              <Link
                href="/login"
                className="flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-brand-navy transition-colors"
              >
                <ArrowLeft className="h-4 w-4" />
                Back to sign in
              </Link>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
