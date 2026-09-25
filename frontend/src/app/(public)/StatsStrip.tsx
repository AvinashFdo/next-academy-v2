'use client';

import { motion } from 'framer-motion';

// TODO: Replace with live API data once a platform-stats endpoint is available
const STATS = [
  { value: '2,400+', label: 'Learners enrolled' },
  { value: '48',     label: 'Expert courses' },
  { value: '94%',    label: 'Completion rate' },
  { value: '4.8 / 5', label: 'Average rating' },
];

export default function StatsStrip() {
  return (
    <section className="bg-[#0D0F1F]">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 xl:px-10 py-12">
        <div className="grid grid-cols-2 lg:grid-cols-4">
          {STATS.map((stat, i) => (
            <motion.div
              key={stat.label}
              initial={{ opacity: 0, y: 12 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{
                duration: 0.45,
                delay: i * 0.07,
                ease: [0.25, 0.46, 0.45, 0.94],
              }}
              className={`flex flex-col items-center text-center py-8 px-6${
                i < STATS.length - 1 ? ' lg:border-r lg:border-white/10' : ''
              }`}
            >
              <span className="text-3xl font-bold text-white mb-1.5 tabular-nums">
                {stat.value}
              </span>
              <span className="text-sm text-slate-400">{stat.label}</span>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}
