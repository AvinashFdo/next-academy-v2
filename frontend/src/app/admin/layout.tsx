import StaffShell from '@/components/layout/StaffShell';

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <StaffShell allowedRoles={['ADMIN']}>{children}</StaffShell>;
}
