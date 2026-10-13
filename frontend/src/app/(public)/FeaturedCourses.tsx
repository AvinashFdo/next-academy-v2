'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import CourseCard, { type CourseCardProps } from '@/components/course/CourseCard';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import Chip from '@/components/common/Chip';
import SectionDivider from '@/components/common/SectionDivider';

interface FeaturedCoursesProps {
  courses: CourseCardProps[];
}

export default function FeaturedCourses({ courses }: FeaturedCoursesProps) {
  const categories = useMemo(
    () => Array.from(new Set(courses.map((c) => c.category).filter(Boolean))),
    [courses],
  );
  const [activeCategory, setActiveCategory] = useState<string | null>(null);

  if (courses.length === 0) return null;

  const filtered = activeCategory ? courses.filter((c) => c.category === activeCategory) : courses;

  return (
    <section className="relative bg-tint">
      <SectionDivider className="bg-off" />
      <div className="relative max-w-[1240px] mx-auto px-7 pt-[110px] pb-[120px]">
        <div className="text-center">
          <p className="text-[13px] font-bold tracking-[.1em] text-accent">FEATURED COURSES</p>
          <h2 className="mt-2.5 text-[clamp(32px,3.6vw,46px)] tracking-[-0.03em] font-extrabold">
            Start learning today
          </h2>
          <p className="mt-3 mx-auto max-w-[560px] text-[17px] text-muted">
            Explore our most popular courses, picked by learners like you.
          </p>
        </div>

        {categories.length > 1 && (
          <div className="flex gap-2 justify-center flex-wrap mt-7 mb-9">
            <Chip label="All" active={activeCategory === null} onClick={() => setActiveCategory(null)} />
            {categories.map((cat) => (
              <Chip key={cat} label={cat} active={activeCategory === cat} onClick={() => setActiveCategory(cat)} />
            ))}
          </div>
        )}

        <div className="grid gap-5" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(270px, 1fr))' }}>
          {filtered.map((course) => (
            <CourseCard key={course.id} {...course} />
          ))}
        </div>

        <div className="text-center mt-9">
          <Link
            href="/catalog"
            className={cn(buttonVariants({ variant: 'outline', size: 'lg' }), 'hover:bg-ink hover:text-white')}
          >
            Browse all courses
          </Link>
        </div>
      </div>
    </section>
  );
}
