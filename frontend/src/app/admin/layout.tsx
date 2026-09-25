import RequireAuth from '@/components/auth/RequireAuth';
import Sidebar from '@/components/layout/Sidebar';
import AdminTopBar from '@/components/layout/AdminTopBar';

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <RequireAuth allowedRoles={['ADMIN']}>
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
