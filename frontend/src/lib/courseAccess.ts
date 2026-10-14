export const REFUNDED_ACCESS_MESSAGE = 'Your access ended because this purchase was refunded.';

interface RefundedAccessBody {
  code?: string;
  courseSlug?: string | null;
}

/**
 * If this request failed because the learner's purchase was refunded
 * (403 COURSE_ACCESS_REFUNDED), send them to the course page (where they can buy
 * it again and a message explains what happened) and return true.
 */
export function redirectIfRefunded(err: unknown): boolean {
  const response = (err as { response?: { status?: number; data?: RefundedAccessBody } })?.response;
  if (response?.status !== 403 || response.data?.code !== 'COURSE_ACCESS_REFUNDED') return false;
  const slug = response.data.courseSlug;
  window.location.replace(slug ? `/courses/${encodeURIComponent(slug)}?access=refunded` : '/catalog');
  return true;
}
