'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { useRouter, useSearchParams } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import RequireAuth from '@/components/auth/RequireAuth';
import ConfirmModal from '@/components/common/ConfirmModal';
import ErrorMessage from '@/components/common/ErrorMessage';
import LoadingSpinner from '@/components/common/LoadingSpinner';
import Navbar from '@/components/layout/Navbar';
import StatusPill, { StatusPillStatus } from '@/components/common/StatusPill';
import Toggle from '@/components/common/Toggle';
import { updateStoredUser } from '@/lib/auth';
import { apiGet, apiPatch } from '@/lib/api';
import { formatPrice, getImageUrl } from '@/lib/utils';

// ─── Types ────────────────────────────────────────────────────────────────────

interface Me {
  id: string;
  name: string;
  email: string;
  profileImage: string | null;
  authProvider: 'LOCAL' | 'GOOGLE';
  createdAt: string;
}

interface NotificationPrefs {
  notifyCourseUpdates: boolean;
  notifyQuizResults: boolean;
  notifyCertificates: boolean;
  notifyMarketing: boolean;
}

interface Transaction {
  id: string;
  amount: number;
  currency: string;
  status: 'PENDING' | 'COMPLETED' | 'FAILED' | 'REFUNDED';
  createdAt: string;
  course: { id: string; title: string; slug: string; thumbnail: string | null };
}

type ProfileTab = 'details' | 'security' | 'notifications' | 'purchases';

const TABS: { key: ProfileTab; label: string }[] = [
  { key: 'details', label: 'Profile details' },
  { key: 'security', label: 'Password & security' },
  { key: 'notifications', label: 'Notifications' },
  { key: 'purchases', label: 'Purchase history' },
];

const TRANSACTION_STATUS_PILL: Record<Transaction['status'], StatusPillStatus> = {
  COMPLETED: 'PAID',
  PENDING: 'PENDING',
  FAILED: 'FAILED',
  REFUNDED: 'REFUNDED',
};

function extractErrorMessage(err: unknown, fallback: string): string {
  return (err as { response?: { data?: { error?: string } } })?.response?.data?.error ?? fallback;
}

function formatShortDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', { day: '2-digit', month: 'short', year: 'numeric' });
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

  useEffect(() => {
    setName(me.name);
  }, [me]);

  useEffect(() => {
    return () => {
      if (photoPreview) URL.revokeObjectURL(photoPreview);
    };
  }, [photoPreview]);

  const isGoogle = me.authProvider === 'GOOGLE';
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
        <div className="relative w-[72px] h-[72px] rounded-[22px] overflow-hidden bg-tint-strong flex-none">
          {displayPhotoUrl ? (
            <Image src={displayPhotoUrl} alt="" fill className="object-cover" sizes="72px" />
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
        <button
          onClick={() => fileInputRef.current?.click()}
          className="border-[1.5px] border-ink bg-white text-sm font-bold px-4 py-2.5 rounded-[11px] hover:bg-off transition-colors"
        >
          Change photo
        </button>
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
            className="text-[15px] px-3.5 py-3 border-[1.5px] border-border-strong rounded-xl outline-none focus:border-accent focus:shadow-[0_0_0_4px_#DCEAFB] transition-shadow"
          />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Email
          <input
            value={me.email}
            disabled
            className="text-[15px] px-3.5 py-3 border-[1.5px] border-border-strong rounded-xl outline-none bg-header text-muted"
          />
        </label>
      </div>

      {isGoogle && (
        <div className="mt-3 flex gap-2.5 items-center bg-header rounded-xl px-3.5 py-3 text-sm text-body">
          <span className="w-[22px] h-[22px] rounded-full bg-white grid place-items-center font-extrabold text-[11px] text-accent flex-none">
            G
          </span>
          You sign in with Google, so your email is managed by your Google account.
        </div>
      )}

      <div className="flex justify-end gap-2.5 mt-7 pt-5 border-t border-[#EEF2F8]">
        <button
          onClick={handleCancel}
          disabled={!isDirty || isSaving}
          className="border-[1.5px] border-border-strong bg-white text-sm font-bold px-[18px] py-2.5 rounded-[11px] hover:bg-off transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        >
          Cancel
        </button>
        <button
          onClick={handleSave}
          disabled={!isDirty || isSaving}
          className="inline-flex items-center gap-2 border-none bg-accent hover:bg-accent-hover text-white text-sm font-bold px-5 py-3 rounded-[11px] transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
        >
          {isSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          Save changes
        </button>
      </div>

      <ConfirmModal
        open={showRemoveConfirm}
        onOpenChange={setShowRemoveConfirm}
        title="Remove profile photo?"
        description="You can add a new one any time. This takes effect after you save changes."
        confirmLabel="Remove"
        variant="danger"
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
  const isGoogle = me.authProvider === 'GOOGLE';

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

  const handleGoogleClick = () => {
    toast('Google account linking isn’t available yet.');
  };

  return (
    <>
      <h2 className="text-[22px] font-extrabold">Password &amp; security</h2>

      {isGoogle ? (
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
              className="text-[15px] px-3.5 py-3 border-[1.5px] border-border-strong rounded-xl outline-none focus:border-accent focus:shadow-[0_0_0_4px_#DCEAFB] transition-shadow"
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
              className="text-[15px] px-3.5 py-3 border-[1.5px] border-border-strong rounded-xl outline-none focus:border-accent focus:shadow-[0_0_0_4px_#DCEAFB] transition-shadow"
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
              className="text-[15px] px-3.5 py-3 border-[1.5px] border-border-strong rounded-xl outline-none focus:border-accent focus:shadow-[0_0_0_4px_#DCEAFB] transition-shadow"
            />
          </label>
          <button
            type="submit"
            disabled={isSaving}
            className="self-start inline-flex items-center gap-2 border-none bg-accent hover:bg-accent-hover text-white text-sm font-bold px-5 py-3 rounded-[11px] transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {isSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Update password
          </button>
        </form>
      )}

      <h3 className="text-[17px] font-extrabold mt-8">Connected accounts</h3>
      <div className="mt-3 flex items-center gap-3.5 border border-border rounded-2xl px-4 py-3.5">
        <span className="w-[38px] h-[38px] rounded-[11px] bg-tint grid place-items-center font-extrabold text-accent flex-none">
          G
        </span>
        <div className="flex-1 min-w-0">
          <div className="font-bold">Google</div>
          <div className="text-[13px] text-subtle">
            {isGoogle ? `Connected · ${me.email}` : 'Not connected'}
          </div>
        </div>
        <button
          onClick={handleGoogleClick}
          className="border-[1.5px] border-border-strong bg-white text-sm font-bold px-3.5 py-2.5 rounded-[10px] hover:bg-off transition-colors"
        >
          {isGoogle ? 'Disconnect' : 'Connect'}
        </button>
      </div>
    </>
  );
}

// ─── Notifications panel ──────────────────────────────────────────────────────

const NOTIFICATION_ITEMS: { key: keyof NotificationPrefs; title: string; desc: string }[] = [
  { key: 'notifyCourseUpdates', title: 'Course updates', desc: 'New lessons or changes to courses you are enrolled in' },
  { key: 'notifyQuizResults', title: 'Quiz results', desc: 'A summary each time you complete a quiz' },
  { key: 'notifyCertificates', title: 'Certificates', desc: 'When a new certificate is ready to download' },
  { key: 'notifyMarketing', title: 'New courses & offers', desc: 'Occasional emails about new courses' },
];

function NotificationsPanel() {
  const [prefs, setPrefs] = useState<NotificationPrefs | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [savingKey, setSavingKey] = useState<keyof NotificationPrefs | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await apiGet<{ preferences: NotificationPrefs }>('/api/users/me/notifications');
        if (active) setPrefs(res.data.preferences);
      } catch {
        if (active) toast.error('Failed to load notification preferences', { duration: 6000 });
      } finally {
        if (active) setIsLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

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
      {isLoading || !prefs ? (
        <div className="flex justify-center py-10">
          <Loader2 className="h-6 w-6 animate-spin text-accent" />
        </div>
      ) : (
        <div className="flex flex-col mt-4">
          {NOTIFICATION_ITEMS.map((item) => (
            <div key={item.key} className="flex items-center gap-4 py-4 border-b border-[#EEF2F8] last:border-b-0">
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

// ─── Purchase history panel ───────────────────────────────────────────────────

function PurchasesPanel() {
  const [transactions, setTransactions] = useState<Transaction[] | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await apiGet<{ transactions: Transaction[] }>('/api/users/me/transactions');
        if (active) setTransactions(res.data.transactions);
      } catch {
        if (active) toast.error('Failed to load purchase history', { duration: 6000 });
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleReceiptClick = () => {
    toast('Receipt downloads aren’t available yet.');
  };

  return (
    <>
      <h2 className="text-[22px] font-extrabold">Purchase history</h2>

      {transactions === null ? (
        <div className="flex justify-center py-10">
          <Loader2 className="h-6 w-6 animate-spin text-accent" />
        </div>
      ) : transactions.length === 0 ? (
        <div className="mt-4 py-10 text-center text-body">You haven&apos;t purchased any courses yet.</div>
      ) : (
        <div className="mt-[18px] border border-border rounded-2xl overflow-hidden overflow-x-auto">
          <div
            className="grid gap-3 px-4 py-2.5 bg-header text-xs font-bold tracking-[.06em] text-subtle min-w-[620px]"
            style={{ gridTemplateColumns: '110px minmax(180px,1fr) 90px 100px 90px' }}
          >
            <span>DATE</span>
            <span>COURSE</span>
            <span>AMOUNT</span>
            <span>STATUS</span>
            <span />
          </div>
          {transactions.map((t) => (
            <div
              key={t.id}
              className="grid gap-3 px-4 py-3.5 border-t border-[#EEF2F8] text-sm items-center min-w-[620px]"
              style={{ gridTemplateColumns: '110px minmax(180px,1fr) 90px 100px 90px' }}
            >
              <span className="text-subtle">{formatShortDate(t.createdAt)}</span>
              <span className="font-bold truncate">{t.course.title}</span>
              <span className="font-bold">{formatPrice(t.amount, { cents: true })}</span>
              <span>
                <StatusPill status={TRANSACTION_STATUS_PILL[t.status]} />
              </span>
              <button onClick={handleReceiptClick} className="text-accent font-bold hover:underline text-left">
                Receipt
              </button>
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
        <div className="pt-16 flex items-center justify-center min-h-[calc(100vh-4rem)]">
          <Loader2 className="h-7 w-7 animate-spin text-accent" />
        </div>
      </>
    );
  }

  const avatarUrl = getImageUrl(me.profileImage);
  const learnerSince = new Date(me.createdAt).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

  return (
    <>
      <Navbar />
      <div className="pt-16 bg-off min-h-screen">
        <section style={{ background: 'linear-gradient(180deg, #FFFFFF 0%, #EAF2FC 100%)' }}>
          <div className="max-w-[1240px] mx-auto px-7 pt-10 pb-9 flex items-center gap-5 flex-wrap">
            <div className="relative w-[88px] h-[88px] rounded-[28px] overflow-hidden bg-tint-strong border-4 border-white shadow-[0_16px_30px_-18px_rgba(20,35,70,.5)] flex-none">
              {avatarUrl ? (
                <Image src={avatarUrl} alt="" fill className="object-cover" sizes="88px" />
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

        <section className="max-w-[1240px] mx-auto px-7 pt-7 pb-20 flex gap-6 flex-wrap items-start">
          <nav className="flex-[0_1_250px] min-w-[220px] bg-white border border-border rounded-[20px] p-2 flex flex-col gap-0.5">
            {TABS.map((t) => (
              <button
                key={t.key}
                onClick={() => setTab(t.key)}
                className={`text-left px-3.5 py-3 rounded-xl text-[15px] font-semibold transition-colors ${
                  activeTab === t.key ? 'bg-tint text-accent-deep' : 'text-ink hover:bg-off'
                }`}
              >
                {t.label}
              </button>
            ))}
          </nav>

          <div className="flex-[1_1_560px] min-w-0 bg-white border border-border rounded-[24px] p-[30px]">
            {activeTab === 'details' && <DetailsPanel me={me} onUpdated={setMe} />}
            {activeTab === 'security' && <SecurityPanel me={me} />}
            {activeTab === 'notifications' && <NotificationsPanel />}
            {activeTab === 'purchases' && <PurchasesPanel />}
          </div>
        </section>
      </div>
    </>
  );
}

export default function LearnerProfilePage() {
  return (
    <RequireAuth allowedRoles={['LEARNER']}>
      <Suspense fallback={<LoadingSpinner fullPage />}>
        <ProfilePageContent />
      </Suspense>
    </RequireAuth>
  );
}
