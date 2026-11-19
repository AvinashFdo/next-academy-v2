import { AlertCircle, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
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
        <AlertCircle className="h-5 w-5 text-danger" aria-hidden="true" />
      </div>
      <p role="alert" className="text-sm text-muted max-w-sm">{message}</p>
      {onRetry && (
        <Button type="button" variant="outline-light" onClick={onRetry}>
          <RefreshCw aria-hidden="true" />
          Try again
        </Button>
      )}
    </div>
  );

  return content;
}
