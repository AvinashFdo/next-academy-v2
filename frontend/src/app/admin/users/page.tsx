'use client';

import { useState, useEffect } from 'react';
import { Eye, EyeOff, Loader2, Pencil, Plus, Search, Users, X } from 'lucide-react';
import { toast } from 'sonner';
import { apiGet, apiPost, apiPut, apiPatch } from '@/lib/api';
import EmptyState from '@/components/common/EmptyState';
import ErrorMessage from '@/components/common/ErrorMessage';
import ConfirmModal from '@/components/common/ConfirmModal';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';

// ─── Types ────────────────────────────────────────────────────────────────────

interface User {
  id: string;
  name: string;
  email: string;
  role: 'LEARNER' | 'ADMIN' | 'FINANCE';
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
}

// ─── Style maps ───────────────────────────────────────────────────────────────

const ROLE_STYLES: Record<string, string> = {
  LEARNER: 'bg-slate-100 text-slate-600',
  ADMIN:   'bg-blue-50 text-blue-700',
  FINANCE: 'bg-purple-50 text-purple-700',
};

const STATUS_STYLES: Record<string, string> = {
  ACTIVE:   'bg-green-50 text-green-700',
  INACTIVE: 'bg-red-50 text-red-700',
};

const AVATAR_COLORS: Record<string, string> = {
  LEARNER: 'bg-slate-200 text-slate-600',
  ADMIN:   'bg-blue-100 text-blue-700',
  FINANCE: 'bg-purple-100 text-purple-700',
};

function capFirst(s: string) {
  return s.charAt(0) + s.slice(1).toLowerCase();
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

const LIMIT = 20;

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function AdminUsersPage() {
  // List state
  const [users, setUsers] = useState<User[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fetchKey, setFetchKey] = useState(0);

  // Filters
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  // Add user dialog
  const [addOpen, setAddOpen] = useState(false);
  const [addName, setAddName] = useState('');
  const [addEmail, setAddEmail] = useState('');
  const [addPassword, setAddPassword] = useState('');
  const [addRole, setAddRole] = useState<'ADMIN' | 'FINANCE'>('ADMIN');
  const [showPassword, setShowPassword] = useState(false);
  const [isAdding, setIsAdding] = useState(false);

  // Edit user sheet
  const [editOpen, setEditOpen] = useState(false);
  const [editUser, setEditUser] = useState<User | null>(null);
  const [editName, setEditName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editRole, setEditRole] = useState<'LEARNER' | 'ADMIN' | 'FINANCE'>('LEARNER');
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Status toggle
  const [statusTarget, setStatusTarget] = useState<User | null>(null);
  const [isChangingStatus, setIsChangingStatus] = useState(false);

  // ─── Debounce ──────────────────────────────────────────────────────────────

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [search]);

  // ─── Fetch users ───────────────────────────────────────────────────────────

  useEffect(() => {
    let active = true;

    const load = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        if (debouncedSearch) params.set('search', debouncedSearch);
        if (roleFilter) params.set('role', roleFilter);
        if (statusFilter) params.set('status', statusFilter);
        params.set('page', String(page));

        const res = await apiGet<UsersResponse>(`/api/users?${params}`);
        if (!active) return;
        setUsers(res.data.users);
        setTotal(res.data.total);
        setTotalPages(res.data.totalPages);
      } catch {
        if (active) setError('Failed to load users.');
      } finally {
        if (active) setIsLoading(false);
      }
    };

    load();

    return () => { active = false; };
  }, [debouncedSearch, roleFilter, statusFilter, page, fetchKey]);

  // ─── Add user ──────────────────────────────────────────────────────────────

  const resetAddForm = () => {
    setAddName('');
    setAddEmail('');
    setAddPassword('');
    setAddRole('ADMIN');
    setShowPassword(false);
  };

  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsAdding(true);
    try {
      await apiPost('/api/users', {
        name: addName.trim(),
        email: addEmail.trim(),
        password: addPassword,
        role: addRole,
      });
      toast.success('User created successfully');
      setAddOpen(false);
      resetAddForm();
      setFetchKey((k) => k + 1);
    } catch (err: unknown) {
      toast.error((err as { response?: { data?: { error?: string } } })?.response?.data?.error ?? 'Failed to create user', { duration: 6000 });
    } finally {
      setIsAdding(false);
    }
  };

  // ─── Edit user ─────────────────────────────────────────────────────────────

  const openEdit = (user: User) => {
    setEditUser(user);
    setEditName(user.name);
    setEditEmail(user.email);
    setEditRole(user.role);
    setEditOpen(true);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editUser) return;
    setIsSavingEdit(true);
    try {
      await apiPut(`/api/users/${editUser.id}`, {
        name: editName.trim(),
        email: editEmail.trim(),
      });
      if (editRole !== editUser.role) {
        await apiPatch(`/api/users/${editUser.id}/role`, { role: editRole });
      }
      toast.success('User updated');
      setEditOpen(false);
      setEditUser(null);
      setFetchKey((k) => k + 1);
    } catch (err: unknown) {
      toast.error((err as { response?: { data?: { error?: string } } })?.response?.data?.error ?? 'Failed to update user', { duration: 6000 });
    } finally {
      setIsSavingEdit(false);
    }
  };

  // ─── Status toggle ─────────────────────────────────────────────────────────

  const handleStatusToggle = async () => {
    if (!statusTarget) return;
    setIsChangingStatus(true);
    const newStatus = statusTarget.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    try {
      await apiPatch(`/api/users/${statusTarget.id}/status`, { status: newStatus });
      toast.success(newStatus === 'ACTIVE' ? 'User activated' : 'User deactivated');
      setStatusTarget(null);
      setFetchKey((k) => k + 1);
    } catch (err: unknown) {
      toast.error((err as { response?: { data?: { error?: string } } })?.response?.data?.error ?? 'Failed to update status', { duration: 6000 });
    } finally {
      setIsChangingStatus(false);
    }
  };

  const from = total === 0 ? 0 : (page - 1) * LIMIT + 1;
  const to = Math.min(page * LIMIT, total);
  const hasFilters = !!(debouncedSearch || roleFilter || statusFilter);

  const clearFilters = () => {
    setSearch('');
    setDebouncedSearch('');
    setRoleFilter('');
    setStatusFilter('');
    setPage(1);
  };

  // ─── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="max-w-6xl">
      {/* Header */}
      <div className="flex items-start justify-between mb-6 gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-brand-navy">Users</h1>
          <p className="text-sm text-slate-400 mt-0.5">
            Manage learners, admins, and finance accounts
          </p>
        </div>
        <button
          onClick={() => setAddOpen(true)}
          className="inline-flex items-center gap-2 bg-brand-blue text-white text-sm font-semibold px-4 py-2.5 rounded-lg hover:bg-brand-blue-vivid transition-colors shrink-0"
        >
          <Plus className="h-4 w-4" />
          Add user
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-3 mb-6">
        <div className="relative flex-1 min-w-48">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400 pointer-events-none" />
          <Input
            placeholder="Search by name or email..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 h-9 text-sm"
          />
        </div>
        <Select
          value={roleFilter}
          onValueChange={(v) => { setRoleFilter(v ?? ''); setPage(1); }}
          items={[
            { value: '', label: 'All roles' },
            { value: 'LEARNER', label: 'Learner' },
            { value: 'ADMIN', label: 'Admin' },
            { value: 'FINANCE', label: 'Finance' },
          ]}
        >
          <SelectTrigger className="h-9 min-w-32">
            <SelectValue placeholder="All roles" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="">All roles</SelectItem>
            <SelectItem value="LEARNER">Learner</SelectItem>
            <SelectItem value="ADMIN">Admin</SelectItem>
            <SelectItem value="FINANCE">Finance</SelectItem>
          </SelectContent>
        </Select>
        <Select
          value={statusFilter}
          onValueChange={(v) => { setStatusFilter(v ?? ''); setPage(1); }}
          items={[
            { value: '', label: 'All statuses' },
            { value: 'ACTIVE', label: 'Active' },
            { value: 'INACTIVE', label: 'Inactive' },
          ]}
        >
          <SelectTrigger className="h-9 min-w-32">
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
            onClick={clearFilters}
            className="inline-flex items-center gap-1.5 text-sm text-slate-500 border border-slate-200 rounded-lg px-3 py-2 hover:border-slate-300 hover:text-slate-700 transition-colors"
          >
            <X className="h-3.5 w-3.5" />
            Clear filters
          </button>
        )}
      </div>

      {/* Content */}
      {error ? (
        <ErrorMessage message={error} onRetry={() => setFetchKey((k) => k + 1)} />
      ) : (
        <div className="bg-white rounded-xl border border-[#E2E8F0] overflow-hidden">
          {isLoading ? (
            <div className="divide-y divide-[#F8FAFC]">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="px-6 py-4 flex items-center gap-4">
                  <Skeleton className="h-9 w-9 rounded-full shrink-0" />
                  <div className="flex-1 space-y-1.5">
                    <Skeleton className="h-3.5 w-36" />
                    <Skeleton className="h-3 w-48" />
                  </div>
                  <Skeleton className="h-5 w-16 rounded-full hidden md:block" />
                  <Skeleton className="h-5 w-16 rounded-full" />
                  <Skeleton className="h-3.5 w-12 hidden lg:block" />
                  <Skeleton className="h-3.5 w-8 hidden sm:block" />
                  <Skeleton className="h-3.5 w-24 hidden sm:block" />
                  <Skeleton className="h-7 w-28" />
                </div>
              ))}
            </div>
          ) : users.length === 0 ? (
            <EmptyState
              icon={Users}
              title="No users found"
              description={
                hasFilters
                  ? 'Try adjusting your filters.'
                  : 'Add your first staff user to get started.'
              }
              className="py-16"
            />
          ) : (
            <>
              {/* Table header */}
              <div className="px-6 py-2.5 flex items-center gap-4 bg-[#F8FAFC] border-b border-[#F1F5F9]">
                <div className="w-9 shrink-0" />
                <span className="flex-1 text-xs font-semibold uppercase tracking-wide text-slate-400">
                  User
                </span>
                <span className="w-20 text-xs font-semibold uppercase tracking-wide text-slate-400 text-center hidden md:block">
                  Role
                </span>
                <span className="w-20 text-xs font-semibold uppercase tracking-wide text-slate-400 text-center">
                  Status
                </span>
                <span className="w-14 text-xs font-semibold uppercase tracking-wide text-slate-400 hidden lg:block">
                  Auth
                </span>
                <span className="w-14 text-xs font-semibold uppercase tracking-wide text-slate-400 text-right hidden sm:block">
                  Enrolled
                </span>
                <span className="w-24 text-xs font-semibold uppercase tracking-wide text-slate-400 hidden sm:block">
                  Joined
                </span>
                <span className="w-32 shrink-0" />
              </div>

              {/* Rows */}
              <div className="divide-y divide-[#F8FAFC]">
                {users.map((user) => (
                  <div
                    key={user.id}
                    className="px-6 py-3.5 flex items-center gap-4 hover:bg-[#FAFBFC] transition-colors"
                  >
                    {/* Avatar */}
                    <div
                      className={`w-9 h-9 rounded-full flex items-center justify-center text-sm font-bold shrink-0 ${AVATAR_COLORS[user.role] ?? 'bg-slate-100 text-slate-500'}`}
                    >
                      {user.name.charAt(0).toUpperCase()}
                    </div>

                    {/* Name + email */}
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-brand-navy truncate">
                        {user.name}
                      </p>
                      <p className="text-xs text-slate-400 truncate">{user.email}</p>
                    </div>

                    {/* Role badge */}
                    <div className="w-20 hidden md:flex justify-center">
                      <span
                        className={`text-xs font-medium px-2.5 py-0.5 rounded-full ${ROLE_STYLES[user.role] ?? 'bg-slate-100 text-slate-600'}`}
                      >
                        {capFirst(user.role)}
                      </span>
                    </div>

                    {/* Status badge */}
                    <div className="w-20 flex justify-center">
                      <span
                        className={`text-xs font-medium px-2.5 py-0.5 rounded-full ${STATUS_STYLES[user.status] ?? 'bg-slate-100 text-slate-600'}`}
                      >
                        {capFirst(user.status)}
                      </span>
                    </div>

                    {/* Auth provider */}
                    <span className="w-14 text-xs text-slate-400 hidden lg:block">
                      {user.authProvider === 'GOOGLE' ? 'Google' : 'Email'}
                    </span>

                    {/* Enrollments count */}
                    <span className="w-14 text-xs text-slate-500 text-right hidden sm:block">
                      {user._count.enrollments}
                    </span>

                    {/* Joined date */}
                    <span className="w-24 text-xs text-slate-400 hidden sm:block">
                      {formatDate(user.createdAt)}
                    </span>

                    {/* Actions */}
                    <div className="w-32 flex items-center justify-end gap-2 shrink-0">
                      <button
                        onClick={() => openEdit(user)}
                        className="p-1.5 rounded-md text-slate-400 hover:text-brand-blue hover:bg-blue-50 transition-colors"
                        title="Edit user"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      {user.status === 'ACTIVE' ? (
                        <button
                          onClick={() => setStatusTarget(user)}
                          className="text-xs font-medium px-2.5 py-1 rounded-md border border-amber-300 text-amber-700 hover:bg-amber-50 transition-colors"
                        >
                          Deactivate
                        </button>
                      ) : (
                        <button
                          onClick={() => setStatusTarget(user)}
                          className="text-xs font-medium px-2.5 py-1 rounded-md border border-green-300 text-green-700 hover:bg-green-50 transition-colors"
                        >
                          Activate
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* Pagination */}
              {totalPages > 1 && (
                <div className="px-6 py-3.5 flex items-center justify-between border-t border-[#F1F5F9]">
                  <span className="text-xs text-slate-400">
                    Showing {from} to {to} of {total} users
                  </span>
                  <div className="flex gap-2">
                    <button
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      disabled={page === 1}
                      className="text-xs font-medium px-3 py-1.5 rounded-md border border-[#E2E8F0] text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                    >
                      Previous
                    </button>
                    <button
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      disabled={page === totalPages}
                      className="text-xs font-medium px-3 py-1.5 rounded-md border border-[#E2E8F0] text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Add staff user dialog */}
      <Dialog
        open={addOpen}
        onOpenChange={(open) => {
          setAddOpen(open);
          if (!open) resetAddForm();
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add staff user</DialogTitle>
            <DialogDescription>
              Create an admin or finance account. Learners must register through
              the public sign up page.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAddUser} className="space-y-4 mt-2">
            <div>
              <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide block mb-1">
                Name
              </label>
              <Input
                value={addName}
                onChange={(e) => setAddName(e.target.value)}
                placeholder="Full name"
                required
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide block mb-1">
                Email
              </label>
              <Input
                type="email"
                value={addEmail}
                onChange={(e) => setAddEmail(e.target.value)}
                placeholder="email@example.com"
                required
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide block mb-1">
                Password
              </label>
              <div className="relative">
                <Input
                  type={showPassword ? 'text' : 'password'}
                  value={addPassword}
                  onChange={(e) => setAddPassword(e.target.value)}
                  placeholder="Min. 8 characters"
                  required
                  className="pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition-colors"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide block mb-1">
                Role
              </label>
              <Select
                value={addRole}
                onValueChange={(v) => v && setAddRole(v as 'ADMIN' | 'FINANCE')}
              >
                <SelectTrigger className="w-full h-8">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ADMIN">Admin</SelectItem>
                  <SelectItem value="FINANCE">Finance</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => { setAddOpen(false); resetAddForm(); }}
                disabled={isAdding}
                className="inline-flex items-center px-4 py-2 rounded-lg border border-[#E2E8F0] text-sm font-medium text-slate-600 hover:bg-slate-50 transition-colors disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isAdding}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-brand-blue text-white text-sm font-semibold hover:bg-brand-blue-vivid transition-colors disabled:opacity-50"
              >
                {isAdding && <Loader2 className="h-4 w-4 animate-spin" />}
                Create user
              </button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit user dialog */}
      <Dialog
        open={editOpen}
        onOpenChange={(open) => {
          if (!open) { setEditOpen(false); setEditUser(null); }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Edit user</DialogTitle>
            <DialogDescription>
              Update this user&apos;s details and role.
            </DialogDescription>
          </DialogHeader>
          {editUser && (
            <form onSubmit={handleSaveEdit} className="space-y-4 mt-2">
              <div>
                <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide block mb-1">
                  Name
                </label>
                <Input
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide block mb-1">
                  Email
                </label>
                <Input
                  type="email"
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide block mb-1">
                  Role
                </label>
                <Select
                  value={editRole}
                  onValueChange={(v) =>
                    v && setEditRole(v as 'LEARNER' | 'ADMIN' | 'FINANCE')
                  }
                >
                  <SelectTrigger className="w-full h-8">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="LEARNER">Learner</SelectItem>
                    <SelectItem value="ADMIN">Admin</SelectItem>
                    <SelectItem value="FINANCE">Finance</SelectItem>
                  </SelectContent>
                </Select>
                {editRole !== editUser.role && (
                  <p className="text-xs text-amber-600 mt-1.5">
                    Changing this user&apos;s role will affect their access immediately.
                  </p>
                )}
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => { setEditOpen(false); setEditUser(null); }}
                  disabled={isSavingEdit}
                  className="inline-flex items-center px-4 py-2 rounded-lg border border-[#E2E8F0] text-sm font-medium text-slate-600 hover:bg-slate-50 transition-colors disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingEdit}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-brand-blue text-white text-sm font-semibold hover:bg-brand-blue-vivid transition-colors disabled:opacity-50"
                >
                  {isSavingEdit && <Loader2 className="h-4 w-4 animate-spin" />}
                  Save changes
                </button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Status toggle confirm */}
      <ConfirmModal
        open={!!statusTarget}
        onOpenChange={(open) => { if (!open) setStatusTarget(null); }}
        title={statusTarget?.status === 'ACTIVE' ? 'Deactivate user' : 'Activate user'}
        description={
          statusTarget?.status === 'ACTIVE'
            ? 'This user will no longer be able to log in. Their data and history will be preserved.'
            : 'This user will regain access to their account.'
        }
        confirmLabel={statusTarget?.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
        onConfirm={handleStatusToggle}
        isLoading={isChangingStatus}
        variant="default"
      />
    </div>
  );
}
