'use client';

import { useEffect, useState } from 'react';
import { useRouter, useParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Layers } from 'lucide-react';
import { toast } from 'sonner';
import { CourseFormData } from '@/lib/validations';
import CourseForm from '@/components/admin/CourseForm';
import ErrorMessage from '@/components/common/ErrorMessage';
import LoadingSpinner from '@/components/common/LoadingSpinner';
import { apiGet } from '@/lib/api';
import api from '@/lib/api';

interface CourseDetail {
  id: string;
  title: string;
  shortDescription: string;
  description: string;
  category: string;
  type: 'FREE' | 'PAID';
  level: 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED';
  price: number;
  duration: string;
  instructor: string;
  thumbnail: string | null;
  status: 'DRAFT' | 'PUBLISHED' | 'UNPUBLISHED';
  learningOutcomes: string[];
  highlights: string[];
  whoIsItFor: string[];
  entryRequirements: string[];
  courseIncludes: string[];
  faqs: { question: string; answer: string }[];
}

export default function EditCoursePage() {
  const router = useRouter();
  const params = useParams();
  const courseId = String(params.courseId);

  const [course, setCourse] = useState<CourseDetail | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fetchKey, setFetchKey] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    let active = true;

    const load = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const res = await apiGet<{ course: CourseDetail }>(`/api/courses/admin/${courseId}`);
        if (active) setCourse(res.data.course);
      } catch {
        if (active) setError('Failed to load course.');
      } finally {
        if (active) setIsLoading(false);
      }
    };

    load();

    return () => { active = false; };
  }, [courseId, fetchKey]);

  const handleSubmit = async (data: CourseFormData, thumbnail?: File) => {
    setIsSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('data', JSON.stringify(data));
      if (thumbnail) formData.append('thumbnail', thumbnail);

      await api.put(`/api/courses/${courseId}`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      toast.success('Course updated successfully');
      router.push('/admin/courses');
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg ?? 'Failed to update course', { duration: 6000 });
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading) {
    return (
      <div className="p-6 lg:p-8 flex items-center justify-center min-h-64">
        <LoadingSpinner />
      </div>
    );
  }

  if (error || !course) {
    return (
      <div className="p-6 lg:p-8">
        <ErrorMessage
          message={error ?? 'Course not found'}
          onRetry={() => setFetchKey((k) => k + 1)}
        />
      </div>
    );
  }

  return (
    <div className="p-6 lg:p-8 max-w-5xl">
      <div className="flex items-center justify-between gap-4 mb-8">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            href="/admin/courses"
            className="p-1.5 rounded-md text-slate-400 hover:text-brand-navy hover:bg-slate-100 transition-colors shrink-0"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div className="min-w-0">
            <h1 className="text-2xl font-bold tracking-tight text-brand-navy">Edit course</h1>
            <p className="text-sm text-slate-400 mt-0.5 truncate">{course.title}</p>
          </div>
        </div>
        <Link
          href={`/admin/courses/${courseId}/builder`}
          className="inline-flex items-center gap-2 text-sm font-semibold text-slate-700 border border-[#E2E8F0] px-4 py-2.5 rounded-lg hover:bg-slate-50 transition-colors shrink-0"
        >
          <Layers className="h-4 w-4" />
          Go to builder
        </Link>
      </div>

      <div className="bg-white rounded-xl border border-[#E2E8F0] p-6 lg:p-8">
        <CourseForm
          defaultValues={{
            title: course.title,
            shortDescription: course.shortDescription,
            description: course.description,
            category: course.category,
            type: course.type,
            level: course.level,
            price: course.price,
            duration: course.duration,
            instructor: course.instructor,
            status: course.status,
            learningOutcomes: course.learningOutcomes,
            highlights: course.highlights,
            whoIsItFor: course.whoIsItFor,
            entryRequirements: course.entryRequirements,
            courseIncludes: course.courseIncludes,
            faqs: course.faqs,
          }}
          existingThumbnail={course.thumbnail ?? undefined}
          onSubmit={handleSubmit}
          isSubmitting={isSubmitting}
          submitLabel="Save changes"
          onCancel={() => router.push('/admin/courses')}
        />
      </div>
    </div>
  );
}
