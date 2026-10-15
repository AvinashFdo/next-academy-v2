'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useGoogleLogin } from '@react-oauth/google';
import { toast } from 'sonner';
import axios from 'axios';
import { Button } from '@/components/ui/button';
import { apiPost } from '@/lib/api';
import { setAuth, type StoredUser } from '@/lib/auth';
import { getSafeRedirectFromLocation } from '@/lib/redirect';
import { cn } from '@/lib/utils';

interface AuthResponse {
  message: string;
  user: StoredUser;
  token: string;
}

interface GoogleLoginButtonProps {
  label?: string;
  /** Where to go after signing in (same-site path). Default: ?redirect= in the URL, else the role's home. */
  redirectTo?: string;
  /** Called once the user is signed in (e.g. to close a modal). */
  onSignedIn?: () => void;
  className?: string;
}

// "Continue with Google": Google's authorisation-code flow. The popup returns a
// one-time code; the server exchanges it (with the client secret, which never
// reaches the browser) and answers with our own session token.
export default function GoogleLoginButton({ label = 'Continue with Google', redirectTo, onSignedIn, className }: GoogleLoginButtonProps) {
  const router = useRouter();
  const [isLoading, setIsLoading] = useState(false);

  const redirectByRole = (role: string) => {
    if (role === 'ADMIN') router.push('/admin/dashboard');
    else if (role === 'FINANCE') router.push('/finance/dashboard');
    else router.push('/learner/dashboard');
  };

  const handleGoogleLogin = useGoogleLogin({
    flow: 'auth-code',
    onSuccess: async ({ code }) => {
      setIsLoading(true);
      try {
        const res = await apiPost<AuthResponse>('/api/auth/google', { code });
        const { user, token } = res.data;
        setAuth(token, user);
        onSignedIn?.();
        // Same-site paths only (a ?redirect= from the URL is checked; a prop is ours).
        const redirect = redirectTo ?? getSafeRedirectFromLocation();
        if (redirect) router.push(redirect);
        else redirectByRole(user.role);
      } catch (err: unknown) {
        if (axios.isAxiosError(err) && err.response?.data?.error) {
          toast.error(err.response.data.error, { duration: 8000 });
        } else {
          toast.error('Google sign-in failed. Please try again.', { duration: 6000 });
        }
      } finally {
        setIsLoading(false);
      }
    },
    onError: () => {
      toast.error('Google sign-in was cancelled or failed.', { duration: 6000 });
    },
    onNonOAuthError: () => {
      // The popup was closed or blocked: nothing to report beyond a short note.
      toast.error('Google sign-in was cancelled.', { duration: 4000 });
    },
  });

  return (
    <Button
      type="button"
      variant="outline-light"
      size="lg"
      onClick={() => handleGoogleLogin()}
      disabled={isLoading}
      className={cn('w-full bg-white', className)}
    >
      <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
        <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
        <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
        <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
        <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
      </svg>
      {isLoading ? 'Signing in…' : label}
    </Button>
  );
}
