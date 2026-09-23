import Link from 'next/link';
import Image from 'next/image';
import { Clock, User } from 'lucide-react';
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
  BEGINNER:     'bg-green-500/20 text-green-400 border border-green-500/30',
  INTERMEDIATE: 'bg-amber-500/20 text-amber-400 border border-amber-500/30',
  ADVANCED:     'bg-red-500/20 text-red-400 border border-red-500/30',
};

const LEVEL_LABELS: Record<string, string> = {
  BEGINNER:     'Beginner',
  INTERMEDIATE: 'Intermediate',
  ADVANCED:     'Advanced',
};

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
      className="group bg-[#0D0F1F] rounded-2xl overflow-hidden flex flex-col border border-white/5 hover:-translate-y-1 hover:shadow-xl transition-all duration-200"
    >
      {/* Thumbnail with gradient fade at bottom */}
      <div className="relative">
        <div className="relative aspect-video w-full overflow-hidden">
          {thumbnailUrl ? (
            <Image
              src={thumbnailUrl}
              alt={title}
              fill
              className="object-cover group-hover:scale-105 transition-transform duration-300"
              sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
            />
          ) : (
            <div className={`w-full h-full bg-gradient-to-br ${gradient}`} />
          )}
        </div>
        {/* Fade overlay — merges image bottom into navy info section */}
        <div className="absolute bottom-0 left-0 right-0 h-20 -mb-px bg-gradient-to-b from-transparent to-[#0D0F1F]" />
      </div>

      {/* Info section — dark navy with subtle glass sheen */}
      <div className="bg-gradient-to-br from-[#111827] to-[#0D0F1F] flex flex-col flex-1 px-4 pt-2 pb-4 -mt-px">
        {/* Category */}
        <p className="text-[10px] font-semibold text-blue-400 uppercase tracking-widest mb-1.5">
          {category}
        </p>

        {/* Title */}
        <h3 className="text-sm font-semibold text-white leading-snug line-clamp-2 mb-1">
          {title}
        </h3>

        {/* Description */}
        <p className="text-xs text-slate-300 line-clamp-2 flex-1 mb-3 leading-relaxed">
          {shortDescription}
        </p>

        {/* Instructor + Price */}
        <div className="flex items-center justify-between gap-2 mb-2">
          <span className="flex items-center gap-1 text-xs text-slate-300 truncate min-w-0">
            <User className="h-3 w-3 shrink-0" />
            <span className="truncate">{instructor}</span>
          </span>
          {type === 'FREE' ? (
            <span className="text-sm font-bold text-green-400 shrink-0">Free</span>
          ) : (
            <span className="text-sm font-bold text-white shrink-0">
              ${price != null ? Math.round(price) : '--'}
            </span>
          )}
        </div>

        {/* Level + Duration */}
        <div className="flex items-center gap-2.5">
          <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0 ${LEVEL_STYLES[level] ?? 'bg-green-500/20 text-green-400 border border-green-500/30'}`}>
            {LEVEL_LABELS[level] ?? level}
          </span>
          <span className="flex items-center gap-1 text-[10px] text-slate-400">
            <Clock className="h-3 w-3 shrink-0" />
            {duration}
          </span>
        </div>
      </div>
    </Link>
  );
}
