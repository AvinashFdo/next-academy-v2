'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { toast } from 'sonner';
import { CourseFormData } from '@/lib/validations';
import CourseForm from '@/components/admin/CourseForm';
import api from '@/lib/api';

interface CreateCourseResponse {
  message: string;
  course: { id: string };
}

export default function CreateCoursePage() {
  const router = useRouter();
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (data: CourseFormData, thumbnail?: File) => {
    setIsSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('data', JSON.stringify(data));
      if (thumbnail) formData.append('thumbnail', thumbnail);

      const res = await api.post<CreateCourseResponse>('/api/courses', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      toast.success('Course created successfully');
      router.push(`/admin/courses/${res.data.course.id}/builder`);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg ?? 'Failed to create course', { duration: 6000 });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="p-6 lg:p-8 max-w-5xl">
      <div className="flex items-center gap-3 mb-8">
        <Link
          href="/admin/courses"
          className="p-1.5 rounded-md text-slate-400 hover:text-brand-navy hover:bg-slate-100 transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-brand-navy">Create new course</h1>
          <p className="text-sm text-slate-400 mt-0.5">Fill in the details to publish a new course</p>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-[#E2E8F0] p-6 lg:p-8">
        <CourseForm
          defaultValues={{ status: 'DRAFT', type: 'FREE', level: 'BEGINNER' }}
          onSubmit={handleSubmit}
          isSubmitting={isSubmitting}
          submitLabel="Create course"
          onCancel={() => router.push('/admin/courses')}
        />
      </div>
    </div>
  );
}
