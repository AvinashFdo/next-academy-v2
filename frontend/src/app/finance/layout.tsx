import StaffShell from '@/components/layout/StaffShell';

// Read-only finance area. FINANCE users land here after sign-in; ADMIN users
// reach the same pages from the admin sidebar. This is a client-side guard
// only: the data itself is protected by the API (FINANCE/ADMIN on /api/finance).
export default function FinanceLayout({ children }: { children: React.ReactNode }) {
  return <StaffShell allowedRoles={['FINANCE', 'ADMIN']}>{children}</StaffShell>;
}
