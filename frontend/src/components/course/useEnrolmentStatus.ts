'use client';

import { useEffect, useState } from 'react';
import { getToken, getUser } from '@/lib/auth';
import { apiGet } from '@/lib/api';

export type EnrolState = 'loading' | 'guest' | 'not-enrolled' | 'enrolled' | 'staff';

export interface EnrolmentDetails {
  progress: number;
  lastLessonId: string | null;
  lessonsCompleted: number;
}

export interface EnrolmentStatus {
  state: EnrolState;
  enrolment: EnrolmentDetails | null;
  /** The learner bought this course before and was refunded (their access ended). */
  refunded?: boolean;
}

interface CheckResponse {
  isEnrolled: boolean;
  enrollment: { progress: number; lastLessonId: string | null } | null;
  lessonsCompleted?: number;
  refunded?: boolean;
}

// Who is looking at this course, and are they enrolled? Shared by the price
// card, the mobile bottom bar and every EnrollButton so the course page can
// render consistently (the page itself is server-rendered and cacheable, so
// this has to be resolved on the client).
export function useEnrolmentStatus(courseId: string, enabled = true): EnrolmentStatus {
  const [status, setStatus] = useState<EnrolmentStatus>({ state: 'loading', enrolment: null });

  useEffect(() => {
    // A parent that has already resolved the status passes it down and turns this off.
    if (!enabled) return;
    let active = true;

    const load = async () => {
      const token = getToken();
      const user = getUser();

      if (!token || !user) {
        if (active) setStatus({ state: 'guest', enrolment: null });
        return;
      }

      if (user.role === 'ADMIN' || user.role === 'FINANCE') {
        if (active) setStatus({ state: 'staff', enrolment: null });
        return;
      }

      try {
        const res = await apiGet<CheckResponse>(`/api/enrollments/check/${courseId}`);
        if (!active) return;
        const e = res.data.enrollment;
        setStatus({
          state: res.data.isEnrolled ? 'enrolled' : 'not-enrolled',
          enrolment: res.data.isEnrolled && e
            ? { progress: e.progress, lastLessonId: e.lastLessonId, lessonsCompleted: res.data.lessonsCompleted ?? 0 }
            : null,
          refunded: !res.data.isEnrolled && !!res.data.refunded,
        });
      } catch {
        if (active) setStatus({ state: 'not-enrolled', enrolment: null });
      }
    };

    load();
    return () => { active = false; };
  }, [courseId, enabled]);

  return status;
}
