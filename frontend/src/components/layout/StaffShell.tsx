import RequireAuth from '@/components/auth/RequireAuth';
import Sidebar from '@/components/layout/Sidebar';
import AdminTopBar from '@/components/layout/AdminTopBar';

interface StaffShellProps {
  allowedRoles: string[];
  children: React.ReactNode;
}

// The sidebar + top bar frame shared by /admin (ADMIN only) and /finance
// (FINANCE and ADMIN). The sidebar adapts to the signed-in role.
export default function StaffShell({ allowedRoles, children }: StaffShellProps) {
  return (
    <RequireAuth allowedRoles={allowedRoles}>
      <div className="min-h-screen bg-off">
        <Sidebar />
        {/* pt-14 offsets the mobile top bar; lg:pt-0 removes it on desktop */}
        <div className="lg:ml-[248px] pt-14 lg:pt-0 min-h-screen flex flex-col">
          <AdminTopBar />
          <main className="flex-1 w-full max-w-[1360px] px-5 lg:px-7 py-6 lg:py-[26px]">
            {children}
          </main>
        </div>
      </div>
    </RequireAuth>
  );
}
