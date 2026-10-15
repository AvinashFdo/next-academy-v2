'use client';

import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Check, Plus, ShieldCheck, ShieldHalf, UserRound, X } from 'lucide-react';
import { toast } from 'sonner';
import { apiGet, apiPatch, apiPost, apiPut } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import { useOpenSession } from '@/hooks/useOpenSession';
import DataTable, { type DataTableColumn } from '@/components/admin/DataTable';
import Avatar from '@/components/common/Avatar';
import ConfirmDialog from '@/components/common/ConfirmDialog';
import RowMenu, { type RowMenuItem } from '@/components/common/RowMenu';
import SearchInput from '@/components/common/SearchInput';
import SegmentedTabs from '@/components/common/SegmentedTabs';
import StatusPill from '@/components/common/StatusPill';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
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
  hasPassword: boolean;
  googleLinked: boolean;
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

const ROLE_LABELS: Record<Role, string> = { LEARNER: 'Learner', ADMIN: 'Admin', FINANCE: 'Finance' };

const shortDate = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso));

const errorMessage = (err: unknown, fallback: string) =>
  (err as { response?: { data?: { error?: string } } })?.response?.data?.error ?? fallback;

const labelClass = 'block text-sm font-semibold text-ink mb-1.5';

// ─── Page ─────────────────────────────────────────────────────────────────────

// useSearchParams (an incoming ?search=… from a "View learner" link) needs Suspense.
export default function AdminUsersPage() {
  return (
    <Suspense fallback={null}>
      <UsersView />
    </Suspense>
  );
}

function UsersView() {
  const { user: me } = useAuth();
  const initialSearch = useSearchParams().get('search') ?? '';

  const [users, setUsers] = useState<User[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [roleCounts, setRoleCounts] = useState<UsersResponse['roleCounts'] | null>(null);
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fetchKey, setFetchKey] = useState(0);

  const [search, setSearch] = useState(initialSearch);
  const [debouncedSearch, setDebouncedSearch] = useState(initialSearch.trim());
  const [roleTab, setRoleTab] = useState<RoleTab>('ALL');
  const [statusFilter, setStatusFilter] = useState('');

  const [addOpen, setAddOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<User | null>(null);
  const [statusTarget, setStatusTarget] = useState<User | null>(null);
  const [isChangingStatus, setIsChangingStatus] = useState(false);
  const [roleTarget, setRoleTarget] = useState<{ user: User; role: Role } | null>(null);
  const [isChangingRole, setIsChangingRole] = useState(false);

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
      toast.success(next === 'ACTIVE' ? 'User reactivated' : 'User deactivated');
      setStatusTarget(null);
      refresh();
    } catch (err) {
      toast.error(errorMessage(err, 'Could not update the user.'), { duration: 6000 });
    } finally {
      setIsChangingStatus(false);
    }
  };

  const changeRole = async () => {
    if (!roleTarget) return;
    setIsChangingRole(true);
    try {
      await apiPatch(`/api/users/${roleTarget.user.id}/role`, { role: roleTarget.role });
      toast.success(`${roleTarget.user.name} is now ${ROLE_LABELS[roleTarget.role]}`);
      setRoleTarget(null);
      refresh();
    } catch (err) {
      toast.error(errorMessage(err, 'Could not change the role.'), { duration: 6000 });
    } finally {
      setIsChangingRole(false);
    }
  };

  const sendReset = async (u: User) => {
    try {
      await apiPost(`/api/users/${u.id}/password-reset`);
      toast.success(`Password reset email sent to ${u.email}`);
    } catch (err) {
      toast.error(errorMessage(err, 'Could not send the email.'), { duration: 6000 });
    }
  };

  // Disabled items stay visible and say why, rather than silently disappearing.
  const menuItems = (u: User): RowMenuItem[] => {
    const isMe = u.id === me?.id;
    // Google-only = no password to reset or promote; a password account that also linked Google is not.
    const google = !u.hasPassword && (u.googleLinked || u.authProvider === 'GOOGLE');
    const inactive = u.status === 'INACTIVE';
    return [
      { key: 'edit', label: 'Edit details', onSelect: () => setEditTarget(u) },
      {
        key: 'role',
        label: 'Change role',
        disabled: isMe,
        reason: isMe ? 'You can’t change your own role' : undefined,
        children: (['LEARNER', 'ADMIN', 'FINANCE'] as Role[])
          .filter((r) => r !== u.role)
          .map((r) => ({
            key: r,
            label: ROLE_LABELS[r],
            // A Google sign-in account can't be given a staff role.
            disabled: google && r !== 'LEARNER',
            reason: google && r !== 'LEARNER' ? 'Signs in with Google' : undefined,
            onSelect: () => setRoleTarget({ user: u, role: r }),
          })),
      },
      {
        key: 'reset',
        label: 'Send password reset email',
        disabled: google || inactive,
        reason: google ? 'Signs in with Google — no password to reset' : inactive ? 'Reactivate the account first' : undefined,
        onSelect: () => sendReset(u),
      },
      inactive
        ? { key: 'status', label: 'Reactivate', tone: 'success' as const, separatorBefore: true, onSelect: () => setStatusTarget(u) }
        : {
            key: 'status',
            label: 'Deactivate',
            tone: 'danger' as const,
            separatorBefore: true,
            disabled: isMe,
            reason: isMe ? 'You can’t deactivate yourself' : undefined,
            onSelect: () => setStatusTarget(u),
          },
    ];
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
      render: (u) => (
        <span className="text-sm text-body">
          {!u.hasPassword && (u.googleLinked || u.authProvider === 'GOOGLE') ? 'Google' : u.googleLinked ? 'Email + Google' : 'Email'}
        </span>
      ),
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
      render: (u) => <RowMenu label={`Actions for ${u.name}`} items={menuItems(u)} />,
    },
  ];

  const hasFilters = !!(debouncedSearch || statusFilter);
  const fromRow = total === 0 ? 0 : (page - 1) * LIMIT + 1;
  const toRow = Math.min(page * LIMIT, total);
  const staffCount = roleCounts ? roleCounts.ADMIN + roleCounts.FINANCE : 0;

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
          <Plus aria-hidden="true" />
          Add staff user
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2.5 mt-5">
        <SegmentedTabs
          aria-label="User role"
          options={[
            { value: 'ALL' as RoleTab, label: 'All', count: roleCounts?.all },
            { value: 'LEARNER' as RoleTab, label: 'Learners', count: roleCounts?.LEARNER },
            { value: 'ADMIN' as RoleTab, label: 'Admins', count: roleCounts?.ADMIN },
            { value: 'FINANCE' as RoleTab, label: 'Finance', count: roleCounts?.FINANCE },
          ]}
          value={roleTab}
          onChange={(v) => { setRoleTab(v); setPage(1); }}
        />
        <SearchInput
          aria-label="Search users"
          placeholder="Search by name or email…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="min-w-60 flex-1"
        />
        <Select
          value={statusFilter}
          onValueChange={(v) => { setStatusFilter(v ?? ''); setPage(1); }}
          items={[
            { value: '', label: 'All statuses' },
            { value: 'ACTIVE', label: 'Active' },
            { value: 'INACTIVE', label: 'Inactive' },
          ]}
        >
          <SelectTrigger className="min-w-36 bg-white" aria-label="Status">
            <SelectValue placeholder="All statuses" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="">All statuses</SelectItem>
            <SelectItem value="ACTIVE">Active</SelectItem>
            <SelectItem value="INACTIVE">Inactive</SelectItem>
          </SelectContent>
        </Select>
        {hasFilters && (
          <Button
            type="button"
            variant="outline-light"
            onClick={() => { setSearch(''); setDebouncedSearch(''); setStatusFilter(''); setPage(1); }}
          >
            <X aria-hidden="true" />
            Clear filters
          </Button>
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
              <Button type="button" variant="outline-light" size="sm" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1}>
                Previous
              </Button>
              <Button type="button" variant="outline-light" size="sm" onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page === totalPages}>
                Next
              </Button>
            </div>
          </div>
        )}
      </div>

      <AddStaffDialog open={addOpen} onOpenChange={setAddOpen} onCreated={refresh} />

      <EditUserDialog user={editTarget} onClose={() => setEditTarget(null)} onSaved={refresh} />

      <ConfirmDialog
        open={!!statusTarget}
        onOpenChange={(open) => { if (!open) setStatusTarget(null); }}
        title={statusTarget?.status === 'ACTIVE' ? 'Deactivate this user?' : 'Reactivate this user?'}
        description={statusTarget ? `${statusTarget.name} · ${statusTarget.email}` : ''}
        confirmLabel={statusTarget?.status === 'ACTIVE' ? 'Deactivate' : 'Reactivate'}
        onConfirm={toggleStatus}
        isLoading={isChangingStatus}
        tone={statusTarget?.status === 'ACTIVE' ? 'danger' : 'default'}
      >
        <p className="text-sm text-body">
          {statusTarget?.status === 'ACTIVE'
            ? 'They will no longer be able to sign in. Their data and history are kept.'
            : 'They will be able to sign in again.'}
        </p>
      </ConfirmDialog>

      <ConfirmDialog
        open={!!roleTarget}
        onOpenChange={(open) => { if (!open) setRoleTarget(null); }}
        title={roleTarget ? `Change role to ${ROLE_LABELS[roleTarget.role]}?` : 'Change role'}
        description={roleTarget ? `${roleTarget.user.name} · ${roleTarget.user.email}` : ''}
        confirmLabel="Change role"
        onConfirm={changeRole}
        isLoading={isChangingRole}
      >
        <p className="text-sm text-body">
          Changing a role affects what this user can see and do straight away.
          {roleTarget && roleTarget.user.role !== 'LEARNER' && roleTarget.role === 'LEARNER' && ' They will lose access to the admin area.'}
        </p>
      </ConfirmDialog>
    </div>
  );
}

// ─── Add staff user ───────────────────────────────────────────────────────────

const STAFF_ROLES: { value: 'ADMIN' | 'FINANCE'; label: string; description: string; icon: typeof ShieldCheck }[] = [
  { value: 'ADMIN', label: 'Admin', description: 'Manages courses, users, enrolments and certificates.', icon: ShieldCheck },
  { value: 'FINANCE', label: 'Finance', description: 'Sees payments and revenue, and reviews flagged payments.', icon: ShieldHalf },
];

function AddStaffDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: () => void;
}) {
  // Keyed per opening so the form starts empty each time the dialog opens.
  const session = useOpenSession(open);
  return <AddStaffForm key={session} open={open} onOpenChange={onOpenChange} onCreated={onCreated} />;
}

function AddStaffForm({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: () => void;
}) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'ADMIN' | 'FINANCE'>('ADMIN');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const valid = name.trim().length > 0 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

  const submit = async () => {
    setBusy(true);
    try {
      const res = await apiPost<{ user: { inviteSent: boolean | null } }>('/api/users', {
        name: name.trim(),
        email: email.trim(),
        role,
        note: note.trim() || undefined,
      });
      if (res.data.user.inviteSent === false) {
        toast.warning('The account was created, but the invitation email could not be sent. Use “Send password reset email” to try again.', { duration: 8000 });
      } else {
        toast.success(`Invitation sent to ${email.trim()}`);
      }
      onOpenChange(false);
      onCreated();
    } catch (err) {
      toast.error(errorMessage(err, 'Could not create the user.'), { duration: 6000 });
    } finally {
      setBusy(false);
    }
  };

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Add staff user"
      description="They’ll get an email with a link to set their own password. The invitation expires after 7 days."
      confirmLabel="Send invitation"
      onConfirm={submit}
      isLoading={busy}
      confirmDisabled={!valid}
    >
      <div>
        <label htmlFor="add-name" className={labelClass}>Name</label>
        <Input id="add-name" className="h-10" value={name} onChange={(e) => setName(e.target.value)} placeholder="Full name" autoComplete="off" />
      </div>
      <div>
        <label htmlFor="add-email" className={labelClass}>Work email</label>
        <Input id="add-email" className="h-10" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@company.com" autoComplete="off" />
      </div>
      <div>
        <span className={labelClass} id="add-role-label">Role</span>
        <div role="radiogroup" aria-labelledby="add-role-label" className="grid grid-cols-3 gap-2">
          {STAFF_ROLES.map((r) => {
            const active = role === r.value;
            const Icon = r.icon;
            return (
              <button
                key={r.value}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setRole(r.value)}
                className={cn(
                  'relative flex flex-col items-start gap-1 rounded-[14px] border-[1.5px] p-3 text-left transition-colors',
                  active ? 'border-accent bg-tint' : 'border-border-strong bg-white hover:border-tint-mid',
                )}
              >
                <span className="flex items-center gap-1.5 text-sm font-extrabold text-ink">
                  <Icon className="size-4" aria-hidden="true" />
                  {r.label}
                </span>
                <span className="text-xs leading-snug text-subtle">{r.description}</span>
                {active && <Check className="absolute right-2.5 top-2.5 size-4 text-accent" aria-hidden="true" />}
              </button>
            );
          })}
          {/* Instructors are profiles that appear on courses, not people who sign in. */}
          <div
            role="radio"
            aria-checked={false}
            aria-disabled="true"
            className="flex cursor-not-allowed flex-col items-start gap-1 rounded-[14px] border-[1.5px] border-border bg-off p-3 text-left"
          >
            <span className="flex items-center gap-1.5 text-sm font-extrabold text-faint">
              <UserRound className="size-4" aria-hidden="true" />
              Instructor
            </span>
            <span className="text-xs leading-snug text-faint">Instructors are profiles, not sign-ins.</span>
          </div>
        </div>
      </div>
      <div>
        <label htmlFor="add-note" className={labelClass}>
          Note <span className="font-normal text-subtle">(optional, added to the invitation)</span>
        </label>
        <Textarea id="add-note" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} className="min-h-16" />
      </div>
    </ConfirmDialog>
  );
}

// ─── Edit user ────────────────────────────────────────────────────────────────

function EditUserDialog({
  user,
  onClose,
  onSaved,
}: {
  user: User | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const session = useOpenSession(!!user);
  return user ? <EditUserForm key={`${user.id}-${session}`} user={user} onClose={onClose} onSaved={onSaved} /> : null;
}

function EditUserForm({ user, onClose, onSaved }: { user: User; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  const [busy, setBusy] = useState(false);
  const valid = name.trim().length > 0 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

  const submit = async () => {
    setBusy(true);
    try {
      await apiPut(`/api/users/${user.id}`, { name: name.trim(), email: email.trim() });
      toast.success('User updated');
      onClose();
      onSaved();
    } catch (err) {
      toast.error(errorMessage(err, 'Could not update the user.'), { duration: 6000 });
    } finally {
      setBusy(false);
    }
  };

  return (
    <ConfirmDialog
      open
      onOpenChange={(next) => { if (!next) onClose(); }}
      title="Edit details"
      description="Update this user’s name and email. Use the row menu to change their role."
      confirmLabel="Save changes"
      onConfirm={submit}
      isLoading={busy}
      confirmDisabled={!valid}
    >
      <div>
        <label htmlFor="edit-name" className={labelClass}>Name</label>
        <Input id="edit-name" className="h-10" value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div>
        <label htmlFor="edit-email" className={labelClass}>Email</label>
        <Input id="edit-email" className="h-10" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>
    </ConfirmDialog>
  );
}
