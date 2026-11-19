import { AlertCircle, RefreshCw } from 'lucide-react';
import { cn } from '@/lib/utils';

interface ErrorMessageProps {
  message?: string;
  onRetry?: () => void;
  className?: string;
  fullPage?: boolean;
}

export default function ErrorMessage({
  message = 'Something went wrong. Please try again.',
  onRetry,
  className,
  fullPage = false,
}: ErrorMessageProps) {
  const content = (
    <div
      className={cn(
        'flex flex-col items-center gap-3 text-center',
        fullPage ? 'min-h-screen justify-center' : 'py-12',
        className
      )}
    >
      <div className="h-10 w-10 rounded-full bg-danger-bg flex items-center justify-center">
        <AlertCircle className="h-5 w-5 text-danger" />
      </div>
      <p className="text-sm text-muted max-w-sm">{message}</p>
      {onRetry && (
        <button
          onClick={onRetry}
          className="inline-flex items-center gap-2 text-sm text-accent hover:text-accent-hover font-medium transition-colors"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Try again
        </button>
      )}
    </div>
  );

  return content;
}
