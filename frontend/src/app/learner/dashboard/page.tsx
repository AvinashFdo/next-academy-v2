'use client';

import RequireAuth from '@/components/auth/RequireAuth';

export default function LearnerDashboardPage() {
  return (
    <RequireAuth allowedRoles={['LEARNER']}>
      <div>LearnerDashboardPage placeholder</div>
    </RequireAuth>
  );
}
