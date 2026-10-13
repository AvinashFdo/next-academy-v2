'use client';

import { useEffect, useState } from 'react';
import { Eye, EyeOff, Loader2, MoreHorizontal, Pencil, Plus, Search, UserCheck, UserX, X } from 'lucide-react';
import { toast } from 'sonner';
import { apiGet, apiPatch, apiPost, apiPut } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import { useOpenSession } from '@/hooks/useOpenSession';
import DataTable, { type DataTableColumn } from '@/components/admin/DataTable';
import Avatar from '@/components/common/Avatar';
import ConfirmModal from '@/components/common/ConfirmModal';
import SegmentedControl from '@/components/common/SegmentedControl';
import StatusPill from '@/components/common/StatusPill';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';

// ─── Types ────────────────────────────────────────────────────────────────────

type Role = 'LEARNER' | 'ADMIN' | 'FINANCE';

interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  status: 'ACTIVE' | 'INACTIVE';
  authProvider: 'LOCAL' | 'GOOGLE';
  createdAt: string;
  _count: { enrollments: number };
}

interface UsersResponse {
  users: User[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  roleCounts: { all: number; ADMIN: number; FINANCE: number; LEARNER: number };
}

type RoleTab = 'ALL' | Role;

const LIMIT = 20;

const shortDate = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso));

const errorMessage = (err: unknown, fallback: string) =>
  (err as { response?: { data?: { error?: string } } })?.response?.data?.error ?? fallback;

const labelClass = 'block text-sm font-semibold text-ink mb-1.5';

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function AdminUsersPage() {
  const { user: me } = useAuth();

  const [users, setUsers] = useState<User[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [roleCounts, setRoleCounts] = useState<UsersResponse['roleCounts'] | null>(null);
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fetchKey, setFetchKey] = useState(0);

  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [roleTab, setRoleTab] = useState<RoleTab>('ALL');
  const [statusFilter, setStatusFilter] = useState('');

  const [addOpen, setAddOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<User | null>(null);
  const [statusTarget, setStatusTarget] = useState<User | null>(null);
  const [isChangingStatus, setIsChangingStatus] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    let active = true;
    (async () => {
      setIsLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({ page: String(page), limit: String(LIMIT) });
        if (debouncedSearch) params.set('search', debouncedSearch);
        if (roleTab !== 'ALL') params.set('role', roleTab);
        if (statusFilter) params.set('status', statusFilter);
        const res = await apiGet<UsersResponse>(`/api/users?${params}`);
        if (!active) return;
        setUsers(res.data.users);
        setTotal(res.data.total);
        setTotalPages(res.data.totalPages || 1);
        setRoleCounts(res.data.roleCounts);
      } catch {
        if (active) setError('We couldn’t load the users.');
      } finally {
        if (active) setIsLoading(false);
      }
    })();
    return () => { active = false; };
  }, [debouncedSearch, roleTab, statusFilter, page, fetchKey]);

  const refresh = () => setFetchKey((k) => k + 1);

  const toggleStatus = async () => {
    if (!statusTarget) return;
    const next = statusTarget.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    setIsChangingStatus(true);
    try {
      await apiPatch(`/api/users/${statusTarget.id}/status`, { status: next });
      toast.success(next === 'ACTIVE' ? 'User activated' : 'User deactivated');
      setStatusTarget(null);
      refresh();
    } catch (err) {
      toast.error(errorMessage(err, 'Could not update the user.'), { duration: 6000 });
    } finally {
      setIsChangingStatus(false);
    }
  };

  const columns: DataTableColumn<User>[] = [
    {
      key: 'user',
      header: 'User',
      render: (u) => (
        <div className="flex items-center gap-3 min-w-0">
          <Avatar name={u.name} size="md" className="shrink-0" />
          <div className="min-w-0">
            <div className="text-sm font-bold text-ink truncate">
              {u.name}
              {u.id === me?.id && <span className="ml-1.5 text-xs font-semibold text-subtle">(you)</span>}
            </div>
            <div className="text-xs text-faint truncate">{u.email}</div>
          </div>
        </div>
      ),
    },
    {
      key: 'role',
      header: 'Role',
      widthClassName: 'w-28',
      render: (u) =>
        u.role === 'LEARNER' ? (
          <span className="text-sm text-body">Learner</span>
        ) : (
          <StatusPill status={u.role} />
        ),
    },
    {
      key: 'signin',
      header: 'Sign-in',
      widthClassName: 'w-24',
      render: (u) => <span className="text-sm text-body">{u.authProvider === 'GOOGLE' ? 'Google' : 'Email'}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      widthClassName: 'w-28',
      render: (u) => (
        <span className="inline-flex items-center gap-2 text-sm text-body">
          <span
            aria-hidden="true"
            className={cn('size-2 rounded-full', u.status === 'ACTIVE' ? 'bg-success' : 'bg-faint')}
          />
          {u.status === 'ACTIVE' ? 'Active' : 'Inactive'}
        </span>
      ),
    },
    {
      key: 'courses',
      header: 'Courses',
      widthClassName: 'w-24',
      align: 'right',
      render: (u) => <span className="text-sm text-body tabular-nums">{u._count.enrollments}</span>,
    },
    {
      key: 'joined',
      header: 'Joined',
      widthClassName: 'w-32',
      render: (u) => <span className="text-sm text-subtle whitespace-nowrap">{shortDate(u.createdAt)}</span>,
    },
    {
      key: 'actions',
      header: '',
      widthClassName: 'w-14',
      align: 'right',
      render: (u) => {
        const isMe = u.id === me?.id;
        return (
          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label={`Actions for ${u.name}`}
              className="inline-flex size-8 items-center justify-center rounded-lg border border-border text-ink hover:border-accent transition-colors"
            >
              <MoreHorizontal className="h-4 w-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuItem onClick={() => setEditTarget(u)}>
                <Pencil /> Edit details
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={isMe && u.status === 'ACTIVE'}
                onClick={() => setStatusTarget(u)}
                className="flex-wrap"
              >
                {u.status === 'ACTIVE' ? <UserX /> : <UserCheck />}
                {u.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                {isMe && u.status === 'ACTIVE' && (
                  <span className="basis-full pl-[22px] text-xs text-subtle font-normal">You can&apos;t deactivate yourself.</span>
                )}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        );
      },
    },
  ];

  const hasFilters = !!(debouncedSearch || statusFilter);
  const fromRow = total === 0 ? 0 : (page - 1) * LIMIT + 1;
  const toRow = Math.min(page * LIMIT, total);
  const staffCount = roleCounts ? roleCounts.ADMIN + roleCounts.FINANCE : 0;

  const tabLabel = (label: string, count?: number) => (count === undefined ? label : `${label} · ${count}`);

  return (
    <div>
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-[30px] font-extrabold tracking-[-0.03em] text-ink">Users</h1>
          <p className="text-sm text-subtle mt-1">
            {roleCounts
              ? `${roleCounts.LEARNER.toLocaleString('en-GB')} learner${roleCounts.LEARNER !== 1 ? 's' : ''} · ${staffCount} staff`
              : 'Loading…'}
          </p>
        </div>
        <Button type="button" variant="primary" onClick={() => setAddOpen(true)}>
          <Plus className="h-4 w-4" />
          Add staff user
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2.5 mt-5">
        <SegmentedControl
          options={[
            { value: 'ALL', label: tabLabel('All', roleCounts?.all) },
            { value: 'LEARNER', label: tabLabel('Learners', roleCounts?.LEARNER) },
            { value: 'ADMIN', label: tabLabel('Admins', roleCounts?.ADMIN) },
            { value: 'FINANCE', label: tabLabel('Finance', roleCounts?.FINANCE) },
          ]}
          value={roleTab}
          onChange={(v) => { setRoleTab(v); setPage(1); }}
          variant="accent"
          className="bg-white border border-border max-w-full overflow-x-auto"
        />
        <div className="relative flex-1 min-w-60">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-faint pointer-events-none" />
          <Input
            placeholder="Search by name or email…"
            aria-label="Search users"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 h-10"
          />
        </div>
        <Select
          value={statusFilter}
          onValueChange={(v) => { setStatusFilter(v ?? ''); setPage(1); }}
          items={[
            { value: '', label: 'All statuses' },
            { value: 'ACTIVE', label: 'Active' },
            { value: 'INACTIVE', label: 'Inactive' },
          ]}
        >
          <SelectTrigger className="h-10 min-w-36 bg-white" aria-label="Status">
            <SelectValue placeholder="All statuses" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="">All statuses</SelectItem>
            <SelectItem value="ACTIVE">Active</SelectItem>
            <SelectItem value="INACTIVE">Inactive</SelectItem>
          </SelectContent>
        </Select>
        {hasFilters && (
          <button
            type="button"
            onClick={() => { setSearch(''); setDebouncedSearch(''); setStatusFilter(''); setPage(1); }}
            className="inline-flex items-center gap-1.5 text-sm text-muted border border-border rounded-lg px-3 py-2 bg-white hover:border-border-strong hover:text-ink transition-colors"
          >
            <X className="h-3.5 w-3.5" />
            Clear filters
          </button>
        )}
      </div>

      <div className="mt-4">
        {error ? (
          <div className="rounded-2xl border border-border bg-white py-14 text-center">
            <p className="text-sm text-muted">{error}</p>
            <Button type="button" variant="outline-light" className="mt-3" onClick={refresh}>
              Try again
            </Button>
          </div>
        ) : (
          <DataTable
            columns={columns}
            rows={users}
            rowKey={(u) => u.id}
            isLoading={isLoading}
            minWidth={860}
            emptyState={hasFilters || roleTab !== 'ALL' ? 'No users match your filters.' : 'No users yet.'}
          />
        )}

        {!isLoading && !error && total > 0 && (
          <div className="flex items-center justify-between px-1 py-3.5">
            <span className="text-[13px] text-subtle">
              Showing {fromRow}–{toRow} of {total}
            </span>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page === 1}
                className="text-[13px] font-semibold px-3 py-1.5 rounded-lg border border-border text-body hover:bg-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                Previous
              </button>
              <button
                type="button"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page === totalPages}
                className="text-[13px] font-bold px-3 py-1.5 rounded-lg border border-border text-ink hover:bg-white disabled:opacity-40 disabled:cursor-not-allowed disabled:font-semibold disabled:text-body transition-colors"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      <AddStaffDialog open={addOpen} onOpenChange={setAddOpen} onCreated={refresh} />

      <EditUserDialog
        user={editTarget}
        isSelf={editTarget?.id === me?.id}
        onClose={() => setEditTarget(null)}
        onSaved={refresh}
      />

      <ConfirmModal
        open={!!statusTarget}
        onOpenChange={(open) => { if (!open) setStatusTarget(null); }}
        title={statusTarget?.status === 'ACTIVE' ? 'Deactivate this user?' : 'Activate this user?'}
        description={
          statusTarget?.status === 'ACTIVE'
            ? 'They will no longer be able to sign in. Their data and history are kept.'
            : 'They will be able to sign in again.'
        }
        confirmLabel={statusTarget?.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
        onConfirm={toggleStatus}
        isLoading={isChangingStatus}
        variant={statusTarget?.status === 'ACTIVE' ? 'danger' : 'default'}
      />
    </div>
  );
}

// ─── Add staff user ───────────────────────────────────────────────────────────

function AddStaffDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const session = useOpenSession(open);

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!busy) onOpenChange(next); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add staff user</DialogTitle>
          <DialogDescription>
            Create an admin or finance account. Learners must register through the public sign-up page.
          </DialogDescription>
        </DialogHeader>
        {/* The form is its own component, so it starts empty each time the dialog opens. */}
        <AddStaffForm
          key={session}
          busy={busy}
          setBusy={setBusy}
          onCancel={() => onOpenChange(false)}
          onCreated={() => {
            onOpenChange(false);
            onCreated();
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

function AddStaffForm({
  busy,
  setBusy,
  onCancel,
  onCreated,
}: {
  busy: boolean;
  setBusy: (busy: boolean) => void;
  onCancel: () => void;
  onCreated: () => void;
}) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'ADMIN' | 'FINANCE'>('FINANCE');
  const [showPassword, setShowPassword] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiPost('/api/users', { name: name.trim(), email: email.trim(), password, role });
      toast.success('User created');
      onCreated();
    } catch (err) {
      toast.error(errorMessage(err, 'Could not create the user.'), { duration: 6000 });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="grid gap-4">
      <div>
        <label htmlFor="add-name" className={labelClass}>Name</label>
        <Input id="add-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Full name" required />
      </div>
      <div>
        <label htmlFor="add-email" className={labelClass}>Email</label>
        <Input id="add-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" required />
      </div>
      <div>
        <label htmlFor="add-password" className={labelClass}>Password</label>
        <div className="relative">
          <Input
            id="add-password"
            type={showPassword ? 'text' : 'password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="At least 8 characters"
            required
            minLength={8}
            autoComplete="new-password"
            className="pr-10"
          />
          <button
            type="button"
            onClick={() => setShowPassword((v) => !v)}
            aria-label={showPassword ? 'Hide password' : 'Show password'}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-faint hover:text-ink transition-colors"
          >
            {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>
      </div>
      <div>
        <span className={labelClass} id="add-role-label">Role</span>
        <Select
          value={role}
          onValueChange={(v) => v && setRole(v as 'ADMIN' | 'FINANCE')}
          items={[
            { value: 'ADMIN', label: 'Admin' },
            { value: 'FINANCE', label: 'Finance (read-only)' },
          ]}
        >
          <SelectTrigger className="w-full bg-white" aria-labelledby="add-role-label">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ADMIN">Admin</SelectItem>
            <SelectItem value="FINANCE">Finance (read-only)</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <DialogFooter className="gap-2 sm:gap-0">
        <Button type="button" variant="outline-light" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" disabled={busy}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
          Create user
        </Button>
      </DialogFooter>
    </form>
  );
}

// ─── Edit user ────────────────────────────────────────────────────────────────

function EditUserDialog({
  user,
  isSelf,
  onClose,
  onSaved,
}: {
  user: User | null;
  isSelf: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const session = useOpenSession(!!user);

  return (
    <Dialog open={!!user} onOpenChange={(next) => { if (!next && !busy) onClose(); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Edit user</DialogTitle>
          <DialogDescription>Update this user&apos;s details and role.</DialogDescription>
        </DialogHeader>
        {user && (
          <EditUserForm
            key={`${user.id}-${session}`}
            user={user}
            isSelf={isSelf}
            busy={busy}
            setBusy={setBusy}
            onCancel={onClose}
            onSaved={() => {
              onClose();
              onSaved();
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function EditUserForm({
  user,
  isSelf,
  busy,
  setBusy,
  onCancel,
  onSaved,
}: {
  user: User;
  isSelf: boolean;
  busy: boolean;
  setBusy: (busy: boolean) => void;
  onCancel: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  const [role, setRole] = useState<Role>(user.role);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiPut(`/api/users/${user.id}`, { name: name.trim(), email: email.trim() });
      if (role !== user.role) await apiPatch(`/api/users/${user.id}/role`, { role });
      toast.success('User updated');
      onSaved();
    } catch (err) {
      toast.error(errorMessage(err, 'Could not update the user.'), { duration: 6000 });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="grid gap-4">
      <div>
        <label htmlFor="edit-name" className={labelClass}>Name</label>
        <Input id="edit-name" value={name} onChange={(e) => setName(e.target.value)} required />
      </div>
      <div>
        <label htmlFor="edit-email" className={labelClass}>Email</label>
        <Input id="edit-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
      </div>
      <div>
        <span className={labelClass} id="edit-role-label">Role</span>
        <Select
          value={role}
          disabled={isSelf}
          onValueChange={(v) => v && setRole(v as Role)}
          items={[
            { value: 'LEARNER', label: 'Learner' },
            { value: 'ADMIN', label: 'Admin' },
            { value: 'FINANCE', label: 'Finance (read-only)' },
          ]}
        >
          <SelectTrigger className="w-full bg-white" aria-labelledby="edit-role-label">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="LEARNER">Learner</SelectItem>
            <SelectItem value="ADMIN">Admin</SelectItem>
            <SelectItem value="FINANCE">Finance (read-only)</SelectItem>
          </SelectContent>
        </Select>
        {isSelf ? (
          <p className="text-xs text-subtle mt-1.5">You can&apos;t change your own role.</p>
        ) : (
          role !== user.role && (
            <p className="text-xs text-warning-text mt-1.5">Changing this user&apos;s role affects their access straight away.</p>
          )
        )}
      </div>
      <DialogFooter className="gap-2 sm:gap-0">
        <Button type="button" variant="outline-light" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" disabled={busy}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
          Save changes
        </Button>
      </DialogFooter>
    </form>
  );
}
