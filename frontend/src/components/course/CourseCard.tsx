import Link from 'next/link';
import { Clock } from 'lucide-react';
import { getImageUrl } from '@/lib/utils';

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
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const LEVEL_STYLES: Record<string, string> = {
  BEGINNER:     'bg-emerald-50 text-emerald-700',
  INTERMEDIATE: 'bg-amber-50 text-amber-700',
  ADVANCED:     'bg-rose-50 text-rose-700',
};

const LEVEL_LABELS: Record<string, string> = {
  BEGINNER:     'Beginner',
  INTERMEDIATE: 'Intermediate',
  ADVANCED:     'Advanced',
};

// Deterministic gradient per category (consistent across renders)
const PLACEHOLDER_GRADIENTS = [
  'from-[#0D0F1F] to-[#2563EB]',
  'from-slate-800 to-indigo-600',
  'from-indigo-900 to-blue-500',
  'from-slate-700 to-[#2563EB]',
  'from-[#0D0F1F] to-slate-600',
];

function categoryGradient(category: string): string {
  let hash = 0;
  for (let i = 0; i < category.length; i++) {
    hash = (hash * 31 + category.charCodeAt(i)) & 0xffffffff;
  }
  return PLACEHOLDER_GRADIENTS[Math.abs(hash) % PLACEHOLDER_GRADIENTS.length];
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function CourseCard({
  title,
  slug,
  shortDescription,
  category,
  type,
  level,
  price,
  duration,
  instructor,
  thumbnail,
}: CourseCardProps) {
  const thumbnailUrl = getImageUrl(thumbnail);
  const gradient = categoryGradient(category);

  return (
    <Link
      href={`/courses/${slug}`}
      className="group bg-white rounded-xl border border-[#E2E8F0] overflow-hidden flex flex-col hover:-translate-y-0.5 hover:shadow-lg transition-all duration-200"
    >
      {/* Thumbnail */}
      <div className="relative overflow-hidden bg-[#0D0F1F]" style={{ aspectRatio: '16/9' }}>
        {thumbnailUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={thumbnailUrl}
            alt={title}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
          />
        ) : (
          <div
            className={`w-full h-full bg-gradient-to-br ${gradient} flex items-end p-4`}
          >
            <span className="text-white/70 text-[10px] font-semibold uppercase tracking-widest">
              {category}
            </span>
          </div>
        )}
      </div>

      {/* Body */}
      <div className="flex flex-col flex-1 p-5">
        {/* Category */}
        <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-widest mb-2">
          {category}
        </p>

        {/* Title */}
        <h3 className="text-sm font-bold text-[#0D0F1F] leading-snug line-clamp-2 mb-1.5">
          {title}
        </h3>

        {/* Description */}
        <p className="text-xs text-slate-500 line-clamp-2 flex-1 mb-4 leading-relaxed">
          {shortDescription}
        </p>

        {/* Meta */}
        <div className="space-y-2">
          {/* Instructor + Price */}
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-slate-400 truncate">{instructor}</span>
            {type === 'FREE' ? (
              <span className="text-sm font-bold text-emerald-600 shrink-0">Free</span>
            ) : (
              <span className="text-sm font-bold text-[#0D0F1F] shrink-0">
                ${price != null ? Math.round(price) : '--'}
              </span>
            )}
          </div>

          {/* Level + Duration */}
          <div className="flex items-center gap-2.5">
            <span
              className={`text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0 ${LEVEL_STYLES[level] ?? 'bg-slate-100 text-slate-600'}`}
            >
              {LEVEL_LABELS[level] ?? level}
            </span>
            <span className="flex items-center gap-1 text-[10px] text-slate-400">
              <Clock className="h-3 w-3 shrink-0" />
              {duration}
            </span>
          </div>
        </div>
      </div>
    </Link>
  );
}
