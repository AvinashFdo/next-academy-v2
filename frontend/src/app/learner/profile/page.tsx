'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import SafeImage from '@/components/common/SafeImage';
import { useRouter, useSearchParams } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import RequireAuth from '@/components/auth/RequireAuth';
import ConfirmDialog from '@/components/common/ConfirmDialog';
import ErrorMessage from '@/components/common/ErrorMessage';
import Navbar from '@/components/layout/Navbar';
import PurchaseHistory from '@/components/payments/PurchaseHistory';
import Toggle from '@/components/common/Toggle';
import { updateStoredUser } from '@/lib/auth';
import { apiGet, apiPatch } from '@/lib/api';
import { getImageUrl, formatMonthYear } from '@/lib/utils';
import { Button } from '@/components/ui/button';

import PageSkeleton from '@/components/common/PageSkeleton';
import { RowsSkeleton } from '@/components/common/PageSkeleton';
// ─── Types ────────────────────────────────────────────────────────────────────

interface Me {
  id: string;
  name: string;
  email: string;
  profileImage: string | null;
  authProvider: 'LOCAL' | 'GOOGLE';
  /** A password exists (password tools apply), whatever the sign-up method. */
  hasPassword: boolean;
  /** Google sign-in is linked to this account. */
  googleLinked: boolean;
  createdAt: string;
}

interface NotificationPrefs {
  notifyCourseUpdates: boolean;
  notifyQuizResults: boolean;
  notifyCertificates: boolean;
  notifyMarketing: boolean;
}

type ProfileTab = 'details' | 'security' | 'notifications' | 'purchases';

const TABS: { key: ProfileTab; label: string }[] = [
  { key: 'details', label: 'Profile details' },
  { key: 'security', label: 'Password & security' },
  { key: 'notifications', label: 'Notifications' },
  { key: 'purchases', label: 'Purchase history' },
];

function extractErrorMessage(err: unknown, fallback: string): string {
  return (err as { response?: { data?: { error?: string } } })?.response?.data?.error ?? fallback;
}

// ─── Profile details panel ────────────────────────────────────────────────────

function DetailsPanel({ me, onUpdated }: { me: Me; onUpdated: (me: Me) => void }) {
  const [name, setName] = useState(me.name);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [pendingRemove, setPendingRemove] = useState(false);
  const [showRemoveConfirm, setShowRemoveConfirm] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Keep the name field in step with the account (state adjusted during render).
  const [syncedMe, setSyncedMe] = useState(me);
  if (syncedMe !== me) {
    setSyncedMe(me);
    setName(me.name);
  }

  useEffect(() => {
    return () => {
      if (photoPreview) URL.revokeObjectURL(photoPreview);
    };
  }, [photoPreview]);

  // Password tools depend on whether a password exists, not on how the account was created.
  const noPassword = !me.hasPassword;
  const currentPhotoUrl = getImageUrl(me.profileImage);
  const displayPhotoUrl = pendingRemove ? null : (photoPreview ?? currentPhotoUrl);
  const isDirty = name.trim() !== me.name || photoFile !== null || pendingRemove;

  const handlePhotoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!['image/jpeg', 'image/png'].includes(file.type)) {
      toast.error('Please choose a JPG or PNG image.', { duration: 6000 });
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      toast.error('Image must be 2MB or smaller.', { duration: 6000 });
      return;
    }
    if (photoPreview) URL.revokeObjectURL(photoPreview);
    setPhotoFile(file);
    setPendingRemove(false);
    setPhotoPreview(URL.createObjectURL(file));
  };

  const handleConfirmRemove = () => {
    if (photoPreview) URL.revokeObjectURL(photoPreview);
    setPhotoFile(null);
    setPhotoPreview(null);
    setPendingRemove(true);
    setShowRemoveConfirm(false);
  };

  const handleCancel = () => {
    setName(me.name);
    if (photoPreview) URL.revokeObjectURL(photoPreview);
    setPhotoFile(null);
    setPhotoPreview(null);
    setPendingRemove(false);
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const formData = new FormData();
      const trimmedName = name.trim();
      if (trimmedName && trimmedName !== me.name) formData.append('name', trimmedName);
      if (photoFile) formData.append('photo', photoFile);
      else if (pendingRemove) formData.append('removePhoto', 'true');

      const res = await apiPatch<{ user: { name: string; profileImage: string | null } }>(
        '/api/users/me',
        formData,
        { headers: { 'Content-Type': 'multipart/form-data' } }
      );

      const updated: Me = { ...me, name: res.data.user.name, profileImage: res.data.user.profileImage };
      onUpdated(updated);
      updateStoredUser({ name: updated.name, profileImage: updated.profileImage ?? undefined });
      if (photoPreview) URL.revokeObjectURL(photoPreview);
      setPhotoFile(null);
      setPhotoPreview(null);
      setPendingRemove(false);
      toast.success('Profile updated');
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to update profile'), { duration: 6000 });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <>
      <h2 className="text-[22px] font-extrabold">Profile details</h2>

      <div className="flex items-center gap-4 mt-[22px] flex-wrap">
        <div className="relative w-[72px] h-[72px] rounded-card overflow-hidden bg-tint-strong flex-none">
          {displayPhotoUrl ? (
            <SafeImage
              src={displayPhotoUrl}
              alt=""
              className="object-cover"
              sizes="72px"
              fallback={<div className="w-full h-full grid place-items-center text-xl font-bold text-ink">{me.name.trim().charAt(0).toUpperCase() || '?'}</div>}
            />
          ) : (
            <div className="w-full h-full grid place-items-center text-xl font-bold text-ink">
              {me.name.trim().charAt(0).toUpperCase() || '?'}
            </div>
          )}
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png"
          className="hidden"
          onChange={handlePhotoSelect}
        />
        <Button
          variant="outline"
          size="md"
          onClick={() => fileInputRef.current?.click()}
          className="bg-white"
        >
          Change photo
        </Button>
        {displayPhotoUrl && (
          <button
            onClick={() => setShowRemoveConfirm(true)}
            className="border-none bg-transparent text-sm font-bold text-danger hover:underline"
          >
            Remove
          </button>
        )}
        <span className="text-[13px] text-faint">JPG or PNG, max 2MB</span>
      </div>

      <div className="grid gap-[18px] mt-6" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))' }}>
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Full name
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="box-border h-10 text-[15px] px-3 border-[1.5px] border-border-strong rounded-xl outline-none focus:border-accent focus-visible:ring-3 focus-visible:ring-accent/20 focus:shadow-[0_0_0_4px_var(--color-tint-strong)] transition-shadow"
          />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Email
          <input
            value={me.email}
            disabled
            className="box-border h-10 text-[15px] px-3 border-[1.5px] border-border-strong rounded-xl outline-none bg-header text-muted"
          />
        </label>
      </div>

      {noPassword && me.googleLinked && (
        <div className="mt-3 flex gap-2.5 items-center bg-header rounded-xl px-3.5 py-3 text-sm text-body">
          <span className="w-[22px] h-[22px] rounded-full bg-white grid place-items-center font-extrabold text-[11px] text-accent flex-none">
            G
          </span>
          You sign in with Google, so your email is managed by your Google account.
        </div>
      )}

      <div className="flex justify-end gap-2.5 mt-7 pt-5 border-t border-hairline">
        <Button
          variant="outline-light"
          size="md"
          onClick={handleCancel}
          disabled={!isDirty || isSaving}
          className="bg-white"
        >
          Cancel
        </Button>
        <Button
          variant="primary"
          size="md"
          onClick={handleSave}
          disabled={!isDirty || isSaving}
        >
          {isSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          Save changes
        </Button>
      </div>

      <ConfirmDialog
        open={showRemoveConfirm}
        onOpenChange={setShowRemoveConfirm}
        title="Remove profile photo?"
        description="You can add a new one any time. This takes effect after you save changes."
        confirmLabel="Remove"
        destructive
        onConfirm={handleConfirmRemove}
      />
    </>
  );
}

// ─── Password & security panel ────────────────────────────────────────────────

function SecurityPanel({ me }: { me: Me }) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  // Password tools depend on whether a password exists, not on how the account was created.
  const noPassword = !me.hasPassword;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      toast.error('New password must be at least 8 characters.', { duration: 6000 });
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error('New password and confirmation do not match.', { duration: 6000 });
      return;
    }
    setIsSaving(true);
    try {
      await apiPatch('/api/users/me/password', { currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      toast.success('Password updated');
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to update password'), { duration: 6000 });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <>
      <h2 className="text-[22px] font-extrabold">Password &amp; security</h2>

      {noPassword ? (
        <p className="mt-3.5 text-[15px] text-muted leading-relaxed">
          You sign in with Google, so there&apos;s no password to manage here.
        </p>
      ) : (
        <form onSubmit={handleSubmit} className="flex flex-col gap-4 mt-[22px] max-w-[440px]">
          <label className="flex flex-col gap-1.5 text-sm font-semibold">
            Current password
            <input
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="••••••••"
              required
              className="box-border h-10 text-[15px] px-3 border-[1.5px] border-border-strong rounded-xl outline-none focus:border-accent focus-visible:ring-3 focus-visible:ring-accent/20 focus:shadow-[0_0_0_4px_var(--color-tint-strong)] transition-shadow"
            />
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-semibold">
            New password
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Min. 8 characters"
              required
              className="box-border h-10 text-[15px] px-3 border-[1.5px] border-border-strong rounded-xl outline-none focus:border-accent focus-visible:ring-3 focus-visible:ring-accent/20 focus:shadow-[0_0_0_4px_var(--color-tint-strong)] transition-shadow"
            />
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-semibold">
            Confirm new password
            <input
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Repeat password"
              required
              className="box-border h-10 text-[15px] px-3 border-[1.5px] border-border-strong rounded-xl outline-none focus:border-accent focus-visible:ring-3 focus-visible:ring-accent/20 focus:shadow-[0_0_0_4px_var(--color-tint-strong)] transition-shadow"
            />
          </label>
          <Button
            type="submit"
            variant="primary"
            size="md"
            disabled={isSaving}
            className="self-start"
          >
            {isSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Update password
          </Button>
        </form>
      )}

      {/* Read-only for now; linking and unlinking come later. */}
      {me.googleLinked && (
        <>
          <h3 className="text-[17px] font-extrabold mt-8">Connected accounts</h3>
          <div className="mt-3 flex items-center gap-3.5 border border-border rounded-2xl px-4 py-3.5">
            <span className="w-[38px] h-[38px] rounded-control bg-tint grid place-items-center font-extrabold text-accent flex-none">
              G
            </span>
            <div className="flex-1 min-w-0">
              <div className="font-bold">Signed in with Google</div>
              <div className="text-[13px] text-subtle truncate">{me.email}</div>
            </div>
          </div>
        </>
      )}
    </>
  );
}

// ─── Notifications panel ──────────────────────────────────────────────────────

// Only preferences that something actually honours are shown. Course updates,
// Quiz results and New courses & offers have no emails behind them yet (the
// columns and API fields stay), so they are hidden until those emails exist.
const NOTIFICATION_ITEMS: { key: keyof NotificationPrefs; title: string; desc: string }[] = [
  { key: 'notifyCertificates', title: 'Certificates', desc: 'An email when a new certificate is ready to download' },
];

function NotificationsPanel() {
  const [prefs, setPrefs] = useState<NotificationPrefs | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [savingKey, setSavingKey] = useState<keyof NotificationPrefs | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await apiGet<{ preferences: NotificationPrefs }>('/api/users/me/notifications');
        if (active) setPrefs(res.data.preferences);
      } catch {
        if (active) setLoadFailed(true);
      } finally {
        if (active) setIsLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [attempt]);

  const handleToggle = async (key: keyof NotificationPrefs) => {
    if (!prefs) return;
    const previous = prefs;
    const nextValue = !prefs[key];
    setPrefs({ ...prefs, [key]: nextValue });
    setSavingKey(key);
    try {
      await apiPatch('/api/users/me/notifications', { [key]: nextValue });
    } catch {
      setPrefs(previous);
      toast.error('Failed to update notification preference', { duration: 6000 });
    } finally {
      setSavingKey(null);
    }
  };

  return (
    <>
      <h2 className="text-[22px] font-extrabold">Email notifications</h2>
      {loadFailed ? (
        <ErrorMessage
          message="We couldn’t load your notification settings."
          onRetry={() => {
            setLoadFailed(false);
            setIsLoading(true);
            setAttempt((n) => n + 1);
          }}
        />
      ) : isLoading || !prefs ? (
        <RowsSkeleton />
      ) : (
        <div className="flex flex-col mt-4">
          {NOTIFICATION_ITEMS.map((item) => (
            <div key={item.key} className="flex items-center gap-4 py-4 border-b border-hairline last:border-b-0">
              <div className="flex-1">
                <div className="font-bold text-[15px]">{item.title}</div>
                <div className="text-[13px] text-subtle mt-0.5">{item.desc}</div>
              </div>
              <Toggle
                checked={prefs[item.key]}
                onChange={() => handleToggle(item.key)}
                disabled={savingKey === item.key}
                label={item.title}
              />
            </div>
          ))}
        </div>
      )}
    </>
  );
}

// ─── Page content ─────────────────────────────────────────────────────────────

function ProfilePageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fetchKey, setFetchKey] = useState(0);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await apiGet<{ user: Me }>('/api/auth/me');
        if (active) setMe(res.data.user);
      } catch {
        if (active) setError('Failed to load your profile');
      }
    })();
    return () => {
      active = false;
    };
  }, [fetchKey]);

  const tabParam = searchParams.get('tab');
  const activeTab: ProfileTab = TABS.some((t) => t.key === tabParam) ? (tabParam as ProfileTab) : 'details';

  const setTab = (key: ProfileTab) => {
    router.replace(`/learner/profile?tab=${key}`, { scroll: false });
  };

  if (error) {
    return (
      <>
        <Navbar />
        <div className="pt-16 flex items-center justify-center min-h-[calc(100vh-4rem)]">
          <ErrorMessage message={error} onRetry={() => setFetchKey((k) => k + 1)} />
        </div>
      </>
    );
  }

  if (!me) {
    return (
      <>
        <Navbar />
        <div className="pt-16"><PageSkeleton variant="focus" /></div>
      </>
    );
  }

  const avatarUrl = getImageUrl(me.profileImage);
  const learnerSince = formatMonthYear(me.createdAt);

  return (
    <>
      <Navbar />
      <main className="pt-16 bg-off min-h-screen">
        <section style={{ background: 'linear-gradient(180deg, #FFFFFF 0%, #EAF2FC 100%)' }}>
          <div className="content-wrap pt-8 sm:pt-10 pb-9 flex items-center gap-5 flex-wrap">
            <div className="relative w-[88px] h-[88px] rounded-frame overflow-hidden bg-tint-strong border-4 border-white shadow-[0_16px_30px_-18px_rgba(20,35,70,.5)] flex-none">
              {avatarUrl ? (
                <SafeImage
                  src={avatarUrl}
                  alt=""
                  className="object-cover"
                  sizes="88px"
                  fallback={<div className="w-full h-full grid place-items-center text-3xl font-extrabold text-ink">{me.name.trim().charAt(0).toUpperCase() || '?'}</div>}
                />
              ) : (
                <div className="w-full h-full grid place-items-center text-3xl font-extrabold text-ink">
                  {me.name.trim().charAt(0).toUpperCase() || '?'}
                </div>
              )}
            </div>
            <div>
              <h1 className="text-[34px] tracking-[-0.03em] font-extrabold">{me.name}</h1>
              <div className="text-[15px] text-muted mt-1">
                {me.email} · Learner since {learnerSince}
              </div>
            </div>
          </div>
        </section>

        <section className="content-wrap pt-6 sm:pt-7 pb-20 flex flex-col lg:flex-row gap-4 lg:gap-6 lg:flex-wrap items-start">
          <nav aria-label="Profile sections" className="w-full lg:w-auto lg:flex-[0_1_250px] lg:min-w-[220px] bg-white border border-border rounded-[20px] p-2 flex flex-row lg:flex-col gap-1 lg:gap-0.5 overflow-x-auto">
            {TABS.map((t) => (
              <button
                key={t.key}
                onClick={() => setTab(t.key)}
                className={`shrink-0 whitespace-nowrap text-left px-3.5 py-3 rounded-xl text-[15px] font-semibold transition-colors ${
                  activeTab === t.key ? 'bg-tint text-accent-deep' : 'text-ink hover:bg-off'
                }`}
              >
                {t.label}
              </button>
            ))}
          </nav>

          <div className="w-full min-w-0 lg:flex-[1_1_560px] bg-white border border-border rounded-[24px] p-5 sm:p-[30px]">
            {activeTab === 'details' && <DetailsPanel me={me} onUpdated={setMe} />}
            {activeTab === 'security' && <SecurityPanel me={me} />}
            {activeTab === 'notifications' && <NotificationsPanel />}
            {activeTab === 'purchases' && <PurchaseHistory initialReceiptId={searchParams.get('receipt')} />}
          </div>
        </section>
      </main>
    </>
  );
}

export default function LearnerProfilePage() {
  return (
    <RequireAuth allowedRoles={['LEARNER']}>
      <Suspense fallback={<PageSkeleton variant="focus" />}>
        <ProfilePageContent />
      </Suspense>
    </RequireAuth>
  );
}
