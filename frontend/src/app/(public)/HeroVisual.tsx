'use client';

import { motion, type Variants } from 'framer-motion';
import { BookOpen, TrendingUp, Star } from 'lucide-react';

interface CardProps {
  icon: React.ReactNode;
  label: string;
  value: string;
  className?: string;
  variants: Variants;
  delay: number;
}

function StatCard({ icon, label, value, className, variants, delay }: CardProps) {
  return (
    <motion.div
      variants={variants}
      initial="hidden"
      animate="show"
      transition={{ duration: 0.55, delay, ease: [0.25, 0.46, 0.45, 0.94] }}
      className={`absolute bg-white rounded-xl shadow-lg border border-slate-100/80 p-3 flex items-center gap-3 min-w-[140px] ${className ?? ''}`}
    >
      <div className="bg-brand-blue-light p-2 rounded-lg shrink-0">
        {icon}
      </div>
      <div className="min-w-0">
        <p className="text-[11px] text-slate-400 leading-tight">{label}</p>
        <p className="text-sm font-bold text-brand-navy leading-tight">{value}</p>
      </div>
    </motion.div>
  );
}

const fromLeft: Variants = {
  hidden: { x: -28, opacity: 0 },
  show: { x: 0, opacity: 1 },
};

const fromRight: Variants = {
  hidden: { x: 28, opacity: 0 },
  show: { x: 0, opacity: 1 },
};

const fromBottom: Variants = {
  hidden: { y: 28, opacity: 0 },
  show: { y: 0, opacity: 1 },
};

const blockVariant: Variants = {
  hidden: { opacity: 0, scale: 0.97 },
  show: { opacity: 1, scale: 1 },
};

export default function HeroVisual() {
  return (
    <div className="relative w-full aspect-square max-w-[440px] mx-auto select-none" aria-hidden="true">
      {/* Primary navy block */}
      <motion.div
        variants={blockVariant}
        initial="hidden"
        animate="show"
        transition={{ duration: 0.5, ease: [0.25, 0.46, 0.45, 0.94] }}
        className="absolute top-[6%] left-[6%] right-[18%] bottom-[18%] bg-brand-navy rounded-2xl overflow-hidden"
      >
        {/* Subtle dot grid texture inside navy block */}
        <svg className="absolute inset-0 w-full h-full opacity-[0.12]" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <pattern id="hero-dots" x="0" y="0" width="20" height="20" patternUnits="userSpaceOnUse">
              <circle cx="2" cy="2" r="1" fill="white" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#hero-dots)" />
        </svg>
        {/* Vertical accent stripe */}
        <div className="absolute top-[15%] right-[14%] w-[2px] h-[38%] bg-brand-blue rounded-full opacity-50" />
        {/* Horizontal accent stripe */}
        <div className="absolute bottom-[22%] left-[12%] h-[2px] w-[28%] bg-brand-blue-vivid rounded-full opacity-40" />
      </motion.div>

      {/* Brand blue accent block - overlaps bottom-right corner, with progress card content */}
      <motion.div
        variants={blockVariant}
        initial="hidden"
        animate="show"
        transition={{ duration: 0.5, delay: 0.1, ease: [0.25, 0.46, 0.45, 0.94] }}
        className="absolute bottom-[4%] right-[4%] w-[46%] h-[46%] bg-brand-blue rounded-2xl flex flex-col justify-end p-4"
      >
        <p className="text-white/60 text-[10px] font-medium uppercase tracking-widest mb-1">In progress</p>
        <p className="text-white text-sm font-medium leading-tight mb-3">Advanced Leadership</p>
        <div className="w-full h-1 rounded-full bg-white/20 overflow-hidden mb-1.5">
          <div className="h-full w-[65%] bg-white rounded-full" />
        </div>
        <p className="text-white/75 text-[10px]">65% complete</p>
      </motion.div>

      {/* Small navy square - bottom left echo */}
      <motion.div
        variants={blockVariant}
        initial="hidden"
        animate="show"
        transition={{ duration: 0.5, delay: 0.15, ease: [0.25, 0.46, 0.45, 0.94] }}
        className="absolute bottom-[6%] left-[6%] w-[22%] h-[22%] bg-brand-navy/25 rounded-xl"
      />

      {/* Stat card: Courses - top-left, slight counter-clockwise tilt */}
      <StatCard
        icon={<BookOpen className="h-4 w-4 text-brand-blue" />}
        label="Courses available"
        value="48"
        className="-rotate-2 top-[0%] left-[-2%]"
        variants={fromLeft}
        delay={0.35}
      />

      {/* Stat card: Completion rate - center-right, slight clockwise tilt */}
      <StatCard
        icon={<TrendingUp className="h-4 w-4 text-brand-blue" />}
        label="Completion rate"
        value="94%"
        className="rotate-2 top-[36%] right-[-4%]"
        variants={fromRight}
        delay={0.5}
      />

      {/* Stat card: Rating - bottom, slight counter-clockwise tilt */}
      <StatCard
        icon={<Star className="h-4 w-4 text-brand-blue" />}
        label="Average rating"
        value="4.8 / 5"
        className="-rotate-1 bottom-[12%] left-[2%]"
        variants={fromBottom}
        delay={0.65}
      />
    </div>
  );
}
