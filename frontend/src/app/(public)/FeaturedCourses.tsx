import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import CourseCard, { type CourseCardProps } from '@/components/course/CourseCard';

interface FeaturedCoursesProps {
  courses: CourseCardProps[];
}

export default function FeaturedCourses({ courses }: FeaturedCoursesProps) {
  if (courses.length === 0) return null;

  return (
    <section className="bg-white">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 xl:px-10 py-20">

        {/* Section header */}
        <div className="mb-12">
          <p className="text-xs font-semibold uppercase tracking-widest text-[#2563EB] mb-3">
            Featured Courses
          </p>
          <h2 className="text-3xl font-bold tracking-tight text-[#0D0F1F] mb-2">
            Start learning today
          </h2>
          <p className="text-base text-[#475569]">
            Explore our most popular courses
          </p>
        </div>

        {/* Course cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 mb-10">
          {courses.map((course) => (
            <CourseCard key={course.id} {...course} />
          ))}
        </div>

        {/* Browse all */}
        <div className="text-center">
          <Link
            href="/catalog"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#2563EB] hover:text-[#1D4ED8] transition-colors"
          >
            Browse all courses
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

      </div>
    </section>
  );
}
