import RequireAuth from '@/components/auth/RequireAuth';
import Sidebar from '@/components/layout/Sidebar';

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <RequireAuth allowedRoles={['ADMIN']}>
      <div className="min-h-screen bg-[#F8FAFC]">
        <Sidebar />
        {/* pt-14 offsets the mobile top bar; lg:pt-0 removes it on desktop */}
        <main className="lg:ml-60 pt-14 lg:pt-0 min-h-screen">
          {children}
        </main>
      </div>
    </RequireAuth>
  );
}
