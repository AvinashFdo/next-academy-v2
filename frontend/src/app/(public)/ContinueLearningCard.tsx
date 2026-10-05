'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useAuth } from '@/hooks/useAuth';
import { apiGet } from '@/lib/api';
import { getImageUrl } from '@/lib/utils';
import ProgressBar from '@/components/common/ProgressBar';

interface Resume {
  courseId: string;
  courseTitle: string;
  thumbnail: string | null;
  lessonTitle: string;
  lessonNumber: number;
  progress: number;
}

const FALLBACK_THUMBNAIL = '/images/marketing/strip-course.jpg';

const SAMPLE_RESUME: Resume = {
  courseId: '',
  courseTitle: 'Advanced Leadership',
  thumbnail: null,
  lessonTitle: 'Delegating with confidence',
  lessonNumber: 8,
  progress: 65,
};

export default function ContinueLearningCard() {
  const { isLearner } = useAuth();
  const [resume, setResume] = useState<Resume | null>(null);

  useEffect(() => {
    if (!isLearner) return;
    let active = true;
    apiGet<{ resume: Resume | null }>('/api/enrollments/me/stats')
      .then((res) => { if (active) setResume(res.data.resume); })
      .catch(() => {});
    return () => { active = false; };
  }, [isLearner]);

  const data = isLearner && resume ? resume : SAMPLE_RESUME;
  const thumbnailUrl = getImageUrl(data.thumbnail) ?? FALLBACK_THUMBNAIL;
  const href = isLearner && resume ? `/learner/courses/${resume.courseId}/learn` : '/catalog';

  return (
    <Link
      href={href}
      className="col-span-2 bg-white rounded-[20px] p-3 flex gap-3.5 items-center min-w-0 hover:shadow-[0_22px_40px_-22px_rgba(40,70,120,.3)] transition-shadow"
    >
      <div className="relative w-[108px] shrink-0 self-stretch min-h-[120px] rounded-[14px] overflow-hidden bg-tint-strong">
        <Image src={thumbnailUrl} alt="" fill sizes="108px" className="object-cover" />
      </div>
      <div className="flex-1 min-w-0 pr-1.5">
        <div className="text-[11px] font-bold tracking-[.08em] text-accent">CONTINUE LEARNING</div>
        <div className="font-bold text-[17px] mt-1 truncate">{data.courseTitle}</div>
        <div className="text-[13px] text-subtle mt-0.5 truncate">
          Lesson {data.lessonNumber} · {data.lessonTitle}
        </div>
        <div className="mt-3">
          <ProgressBar value={data.progress} size="sm" trackClassName="bg-track" />
        </div>
        <div className="text-xs text-subtle mt-1.5">{Math.round(data.progress)}% complete</div>
      </div>
    </Link>
  );
}
