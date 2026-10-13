import { apiGet } from '@/lib/api';
import type { PickerOption } from '@/components/admin/AsyncPicker';

const PICKER_LIMIT = 20;

// Learners matching a name or email. Searched on the server, so there is no
// cap on how many learners can be found.
export const searchLearners = async (query: string): Promise<PickerOption[]> => {
  const params = new URLSearchParams({ role: 'LEARNER', limit: String(PICKER_LIMIT) });
  if (query) params.set('search', query);
  const res = await apiGet<{ users: { id: string; name: string; email: string }[] }>(`/api/users?${params}`);
  return res.data.users.map((u) => ({ id: u.id, label: u.name, description: u.email }));
};

// Courses of every status, archived included: admins still need to enrol
// people in, or issue certificates for, an archived course.
export const searchCourses = async (query: string): Promise<PickerOption[]> => {
  const params = new URLSearchParams({ status: 'ALL', limit: String(PICKER_LIMIT) });
  if (query) params.set('search', query);
  const res = await apiGet<{ courses: { id: string; title: string; status: string; type: string }[] }>(
    `/api/courses/admin?${params}`
  );
  return res.data.courses.map((c) => ({
    id: c.id,
    label: c.title,
    description: [c.type === 'PAID' ? 'Paid' : 'Free', c.status === 'ARCHIVED' ? 'Archived' : null].filter(Boolean).join(' · '),
    isPaid: c.type === 'PAID',
  }));
};
