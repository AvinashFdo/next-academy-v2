'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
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
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error;
      toast.error(msg ?? 'Failed to create course', { duration: 6000 });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <CourseForm
      mode="create"
      defaultValues={{ status: 'DRAFT', type: 'FREE', level: 'BEGINNER' }}
      onSubmit={handleSubmit}
      isSubmitting={isSubmitting}
    />
  );
}
