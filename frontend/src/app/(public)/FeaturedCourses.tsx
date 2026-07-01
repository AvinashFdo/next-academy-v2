'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { motion } from 'framer-motion';
import CourseCard, { type CourseCardProps } from '@/components/course/CourseCard';
import { apiGet } from '@/lib/api';

type Course = CourseCardProps;

export default function FeaturedCourses() {
  const [courses, setCourses] = useState<Course[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    apiGet<{ courses: Course[] }>('/api/courses?limit=3')
      .then((res) => setCourses(res.data.courses))
      .catch(() => {})
      .finally(() => setLoaded(true));
  }, []);

  if (!loaded || courses.length === 0) return null;

  return (
    <section className="bg-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-20">

        {/* Section header */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.5, ease: [0.25, 0.46, 0.45, 0.94] }}
          className="mb-12"
        >
          <p className="text-xs font-semibold uppercase tracking-widest text-[#2563EB] mb-3">
            Featured Courses
          </p>
          <h2 className="text-3xl font-bold tracking-tight text-[#0D0F1F] mb-2">
            Start learning today
          </h2>
          <p className="text-base text-[#475569]">
            Explore our most popular courses
          </p>
        </motion.div>

        {/* Course cards */}
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.55, delay: 0.1, ease: [0.25, 0.46, 0.45, 0.94] }}
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 mb-10"
        >
          {courses.map((course) => (
            <CourseCard key={course.id} {...course} />
          ))}
        </motion.div>

        {/* Browse all */}
        <motion.div
          initial={{ opacity: 0 }}
          whileInView={{ opacity: 1 }}
          viewport={{ once: true }}
          transition={{ duration: 0.4, delay: 0.2 }}
          className="text-center"
        >
          <Link
            href="/catalog"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#2563EB] hover:text-[#1D4ED8] transition-colors"
          >
            Browse all courses
            <ArrowRight className="h-4 w-4" />
          </Link>
        </motion.div>

      </div>
    </section>
  );
}
