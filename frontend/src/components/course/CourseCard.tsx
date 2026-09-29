import Link from 'next/link';
import Image from 'next/image';
import { BookOpen, Clock, Award, Star } from 'lucide-react';
import { getImageUrl, formatPrice } from '@/lib/utils';

// ─── Types ────────────────────────────────────────────────────────────────────

export interface CourseCardProps {
  id: string;
  title: string;
  slug: string;
  shortDescription: string;
  category: string;
  type: 'FREE' | 'PAID';
  level: 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED';
  price?: number | null;
  duration: string;
  instructor: string;
  thumbnail?: string | null;
  _count: { enrollments: number; lessons: number };
  /** Optional — arrives with the Phase 2 backend rating fields */
  rating?: number | null;
  /** Optional — struck-through original price; discount badge shown only when it exceeds price */
  compareAtPrice?: number | null;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const LEVEL_LABELS: Record<string, string> = {
  BEGINNER: 'Beginner',
  INTERMEDIATE: 'Intermediate',
  ADVANCED: 'Advanced',
};

// ─── Component ────────────────────────────────────────────────────────────────

export default function CourseCard({
  title,
  slug,
  category,
  type,
  level,
  price,
  duration,
  instructor,
  thumbnail,
  _count,
  rating,
  compareAtPrice,
}: CourseCardProps) {
  const thumbnailUrl = getImageUrl(thumbnail);
  const hasDiscount = !!(compareAtPrice && price != null && compareAtPrice > price);

  return (
    <Link
      href={`/courses/${slug}`}
      className="group flex flex-col rounded-[22px] border border-border bg-white p-2.5 transition-all duration-200 hover:-translate-y-1 hover:shadow-[0_22px_40px_-22px_rgba(40,70,120,.3)]"
    >
      {/* Thumbnail — fixed aspect ratio so it holds its proportions at any
          column width, instead of a fixed height that gets relatively
          shorter/more stretched-looking as the grid column widens. */}
      <div className="relative aspect-[16/9] rounded-2xl overflow-hidden bg-off">
        {thumbnailUrl ? (
          <Image
            src={thumbnailUrl}
            alt={title}
            fill
            className="object-cover group-hover:scale-[1.03] transition-transform duration-300"
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-tint">
            <BookOpen className="h-10 w-10 text-accent-soft" />
          </div>
        )}
        <span className="absolute top-3 left-3 rounded-full bg-white px-2.5 py-1 text-xs font-bold text-ink">
          {LEVEL_LABELS[level] ?? level}
        </span>
        {rating != null && (
          <span className="absolute top-3 right-3 flex items-center gap-1 rounded-full bg-ink px-2.5 py-1 text-xs font-bold text-white">
            <Star className="h-3 w-3 text-star fill-star" />
            {rating.toFixed(1)}
          </span>
        )}
      </div>

      {/* Info */}
      <div className="flex flex-col flex-1 px-2 pt-4 pb-1">
        <p className="text-xs font-bold uppercase tracking-[.08em] text-accent">{category}</p>
        <h3 className="mt-1.5 text-[18px] leading-tight font-bold tracking-[-0.01em] text-ink line-clamp-2">
          {title}
        </h3>

        {/* Meta chips */}
        <div className="flex flex-wrap gap-1.5 mt-3">
          <span className="rounded-full bg-off px-2.5 py-1 text-xs text-muted">
            {_count.lessons} lesson{_count.lessons !== 1 ? 's' : ''}
          </span>
          <span className="rounded-full bg-off px-2.5 py-1 text-xs text-muted flex items-center gap-1">
            <Clock className="h-3 w-3" />
            {duration}
          </span>
          <span className="rounded-full bg-off px-2.5 py-1 text-xs text-muted flex items-center gap-1">
            <Award className="h-3 w-3" />
            Certificate
          </span>
        </div>

        {/* Instructor */}
        {instructor && (
          <p className="mt-3.5 text-[13px] text-muted truncate">{instructor}</p>
        )}

        {/* Price + CTA */}
        <div className="flex items-end justify-between gap-2 mt-auto pt-4 border-t border-border mt-4">
          <div className="flex items-baseline gap-2">
            {type === 'FREE' ? (
              <span className="text-[22px] font-extrabold text-ink">Free</span>
            ) : (
              <>
                <span className="text-[22px] font-extrabold text-ink">
                  {price != null ? formatPrice(price) : '--'}
                </span>
                {hasDiscount && (
                  <span className="text-sm text-faint line-through">
                    {formatPrice(compareAtPrice!)}
                  </span>
                )}
              </>
            )}
          </div>
          <span className="text-sm font-bold text-ink shrink-0">View details →</span>
        </div>
      </div>
    </Link>
  );
}
