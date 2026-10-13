'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { CourseFormData } from '@/lib/validations';
import CourseForm from '@/components/admin/CourseForm';
import CourseLifecycleActions from '@/components/admin/CourseLifecycleActions';
import ErrorMessage from '@/components/common/ErrorMessage';
import LoadingSpinner from '@/components/common/LoadingSpinner';
import { apiGet } from '@/lib/api';
import api from '@/lib/api';

interface LessonDetail {
  id: string;
  durationMinutes: number | null;
  quiz: { id: string } | null;
}

interface CourseDetail {
  id: string;
  slug: string;
  title: string;
  shortDescription: string;
  description: string;
  categoryId: string;
  subCategoryId: string | null;
  instructorId: string | null;
  type: 'FREE' | 'PAID';
  level: 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED';
  price: number;
  compareAtPrice: number | null;
  duration: string;
  isFeatured: boolean;
  thumbnail: string | null;
  status: 'DRAFT' | 'PUBLISHED' | 'UNPUBLISHED' | 'ARCHIVED';
  updatedAt: string;
  learningOutcomes: string[];
  highlights: string[];
  whoIsItFor: string[];
  entryRequirements: string[];
  courseIncludes: string[];
  faqs: { question: string; answer: string }[];
  modules: { id: string }[];
  lessons: LessonDetail[];
  _count: { enrollments: number; transactions: number; certificates: number };
}

export default function EditCoursePage() {
  const params = useParams();
  const router = useRouter();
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

  const handleSubmit = async (data: CourseFormData, thumbnail?: File, removeThumbnail?: boolean) => {
    setIsSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('data', JSON.stringify(data));
      if (thumbnail) formData.append('thumbnail', thumbnail);
      else if (removeThumbnail) formData.append('removeThumbnail', 'true');

      await api.put(`/api/courses/${courseId}`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      toast.success('Course updated successfully');
      setFetchKey((k) => k + 1);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error;
      toast.error(msg ?? 'Failed to update course', { duration: 6000 });
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-64">
        <LoadingSpinner />
      </div>
    );
  }

  if (error || !course) {
    return (
      <ErrorMessage
        message={error ?? 'Course not found'}
        onRetry={() => setFetchKey((k) => k + 1)}
      />
    );
  }

  const totalMinutes = course.lessons.reduce((sum, l) => sum + (l.durationMinutes ?? 0), 0);
  const quizzes = course.lessons.filter((l) => l.quiz).length;

  return (
    <CourseForm
      mode="edit"
      courseId={course.id}
      courseSlug={course.slug}
      updatedAt={course.updatedAt}
      defaultValues={{
        title: course.title,
        shortDescription: course.shortDescription,
        description: course.description,
        categoryId: course.categoryId,
        subCategoryId: course.subCategoryId,
        instructorId: course.instructorId,
        type: course.type,
        level: course.level,
        price: course.price,
        compareAtPrice: course.compareAtPrice,
        duration: course.duration,
        isFeatured: course.isFeatured,
        status: course.status,
        learningOutcomes: course.learningOutcomes,
        highlights: course.highlights,
        whoIsItFor: course.whoIsItFor,
        entryRequirements: course.entryRequirements,
        courseIncludes: course.courseIncludes,
        faqs: course.faqs,
      }}
      existingThumbnail={course.thumbnail ?? undefined}
      summary={{
        modules: course.modules.length,
        lessons: course.lessons.length,
        minutes: totalMinutes,
        quizzes,
      }}
      onSubmit={handleSubmit}
      isSubmitting={isSubmitting}
      sidebarExtra={
        <div className="bg-white border border-border rounded-2xl p-5">
          <h2 className="text-base font-extrabold text-ink">Archive or delete</h2>
          <p className="text-xs text-subtle mt-1 mb-3.5">
            Archiving hides the course from new learners; current learners keep access. Deleting is permanent.
          </p>
          <CourseLifecycleActions
            variant="panel"
            course={{
              id: course.id,
              title: course.title,
              status: course.status,
              counts: {
                enrollments: course._count.enrollments,
                transactions: course._count.transactions,
                certificates: course._count.certificates,
              },
            }}
            onChanged={() => setFetchKey((k) => k + 1)}
            onDeleted={() => router.push('/admin/courses')}
          />
        </div>
      }
    />
  );
}
