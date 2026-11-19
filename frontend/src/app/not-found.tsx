import Link from 'next/link';
import { buttonVariants } from '@/components/ui/button';

export default function NotFound() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-off">
      <div className="text-center max-w-md px-6">
        <div className="text-8xl font-bold text-accent mb-4">404</div>
        <h1 className="text-2xl font-semibold text-ink mb-3">
          Page not found
        </h1>
        <p className="text-muted mb-8">
          The page you are looking for does not exist or has been moved.
        </p>
        <Link
          href="/"
          className={buttonVariants({ variant: 'primary' })}
        >
          Back to home
        </Link>
      </div>
    </div>
  );
}
