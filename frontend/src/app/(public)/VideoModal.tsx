'use client';

import { X } from 'lucide-react';
import {
  Dialog, DialogContent, DialogTitle,
} from '@/components/ui/dialog';

// TODO(data): swap in the real product-tour video URL once marketing
// supplies one. Left blank shows a placeholder panel instead of a broken
// embed.
const PRODUCT_TOUR_VIDEO_URL = '';

interface VideoModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
}

export default function VideoModal({ open, onOpenChange, title }: VideoModalProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl p-0 overflow-hidden bg-ink" showCloseButton={false}>
        <DialogTitle className="sr-only">{title}</DialogTitle>
        <button
          type="button"
          onClick={() => onOpenChange(false)}
          className="touch-target absolute top-3 right-3 z-10 flex size-9 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 transition-colors"
          aria-label="Close video"
        >
          <X className="h-4 w-4" />
        </button>
        <div className="aspect-video w-full">
          {PRODUCT_TOUR_VIDEO_URL ? (
            <video src={PRODUCT_TOUR_VIDEO_URL} controls autoPlay className="w-full h-full" />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-center px-8">
              <p className="text-white/70 text-sm">
                Video coming soon — this is where &quot;{title}&quot; will play.
              </p>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
