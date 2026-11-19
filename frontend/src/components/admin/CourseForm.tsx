'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { X, Plus, Upload, Loader2, ExternalLink } from 'lucide-react';
import { getImageUrl, slugify, formatPrice, cn } from '@/lib/utils';
import { apiGet } from '@/lib/api';
import { courseSchema, CourseFormData } from '@/lib/validations';
import {
  Form, FormField, FormItem, FormLabel, FormControl, FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { Button, buttonVariants } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import SortableList from '@/components/admin/SortableList';
import StatusPill from '@/components/common/StatusPill';
import Chip from '@/components/common/Chip';
import Toggle from '@/components/common/Toggle';

// ─── Types ────────────────────────────────────────────────────────────────────

interface CategoryOption {
  id: string;
  name: string;
  children: { id: string; name: string }[];
}

interface InstructorOption {
  id: string;
  name: string;
  title: string | null;
  photo: string | null;
  _count: { courses: number };
}

interface CourseFormProps {
  mode: 'create' | 'edit';
  courseId?: string;
  courseSlug?: string;
  updatedAt?: string;
  defaultValues?: Partial<CourseFormData>;
  existingThumbnail?: string;
  summary?: { modules: number; lessons: number; minutes: number; quizzes: number };
  onSubmit: (data: CourseFormData, thumbnail?: File, removeThumbnail?: boolean) => Promise<void>;
  isSubmitting: boolean;
  /** Extra card(s) rendered under "Publishing" in the sidebar (e.g. archive / delete). */
  sidebarExtra?: React.ReactNode;
}

const LEVELS = [
  { value: 'BEGINNER', label: 'Beginner' },
  { value: 'INTERMEDIATE', label: 'Intermediate' },
  { value: 'ADVANCED', label: 'Advanced' },
] as const;

const CONTENT_TABS = [
  { key: 'learningOutcomes', label: 'Learning outcomes', placeholder: 'What will learners be able to do?', add: 'Add outcome' },
  { key: 'highlights', label: 'Highlights', placeholder: 'e.g. Industry-recognised certificate', add: 'Add highlight' },
  { key: 'whoIsItFor', label: "Who it's for", placeholder: 'e.g. People already working in a management role', add: 'Add audience' },
  { key: 'entryRequirements', label: 'Entry requirements', placeholder: 'e.g. No prior experience required', add: 'Add requirement' },
  { key: 'courseIncludes', label: 'Course includes', placeholder: 'e.g. Certificate of completion', add: 'Add item' },
  { key: 'faqs', label: 'FAQs', placeholder: '', add: 'Add FAQ' },
] as const;

type ContentTabKey = typeof CONTENT_TABS[number]['key'];
type StringListKey = Exclude<ContentTabKey, 'faqs'>;

// ─── Small helpers ──────────────────────────────────────────────────────────

function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const minutes = Math.round(diffMs / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} minute${minutes !== 1 ? 's' : ''} ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hour${hours !== 1 ? 's' : ''} ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days !== 1 ? 's' : ''} ago`;
}

function formatMinutes(total: number): string {
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

// ─── Generic string-list editor (Learning outcomes / Highlights / …) ──────
// Defined at module scope (not inside CourseForm) so its component identity
// stays stable across renders — otherwise React remounts it on every
// keystroke and the input loses focus.

function StringListEditor({
  items,
  placeholder,
  addLabel,
  onChange,
}: {
  items: string[];
  placeholder: string;
  addLabel: string;
  onChange: (next: string[]) => void;
}) {
  const update = (index: number, value: string) => {
    const next = [...items];
    next[index] = value;
    onChange(next);
  };
  const remove = (index: number) => onChange(items.filter((_, i) => i !== index));
  return (
    <div>
      <SortableList
        items={items.map((value, index) => ({ id: String(index), value }))}
        onReorder={(next) => onChange(next.map((row) => row.value))}
        handleLabel={(_, index) => `Drag to reorder item ${index + 1}`}
        overlayLabel={(row) => row.value || placeholder}
        rowClassName="pb-2"
        renderItem={(row, index, handle) => (
          <div className="flex items-center gap-2 rounded-xl border border-border px-3 py-1">
            {handle}
            <input
              type="text"
              value={row.value}
              onChange={(e) => update(index, e.target.value)}
              placeholder={placeholder}
              className="box-border h-8 flex-1 min-w-0 text-sm outline-none bg-transparent"
            />
            <Button type="button" variant="ghost" size="icon-sm" aria-label="Remove" onClick={() => remove(index)} className="shrink-0 text-faint hover:text-danger">
              <X className="size-4" />
            </Button>
          </div>
        )}
      />
      <button
        type="button"
        onClick={() => onChange([...items, ''])}
        className="box-border mt-0.5 flex h-10 w-full items-center rounded-xl border-[1.5px] border-dashed border-border-strong px-3 text-left text-sm font-bold text-accent hover:bg-off transition-colors"
      >
        + {addLabel}
      </button>
    </div>
  );
}

function FaqListEditor({
  faqs,
  onChange,
}: {
  faqs: { question: string; answer: string }[];
  onChange: (next: { question: string; answer: string }[]) => void;
}) {
  return (
    <div>
      <SortableList
        items={faqs.map((faq, index) => ({ id: String(index), faq }))}
        onReorder={(next) => onChange(next.map((r) => r.faq))}
        handleLabel={(_, index) => `Drag to reorder FAQ ${index + 1}`}
        overlayLabel={(r) => r.faq.question || 'Untitled FAQ'}
        rowClassName="pb-3"
        renderItem={(r, index, handle) => {
          const faq = r.faq;
          return (
              <div className="border border-border rounded-xl p-3.5 bg-off">
                <div className="flex items-center justify-between mb-2">
                  <span className="flex items-center gap-1.5">
                    {handle}
                    <span className="text-xs font-bold text-subtle uppercase tracking-wide">FAQ {index + 1}</span>
                  </span>
                  <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove FAQ ${index + 1}`} onClick={() => onChange(faqs.filter((_, i) => i !== index))} className="text-faint hover:text-danger">
                    <X className="size-4" />
                  </Button>
                </div>
                <div className="flex flex-col gap-2">
                  <input
                    type="text"
                    value={faq.question}
                    onChange={(e) => {
                      const next = [...faqs];
                      next[index] = { ...next[index], question: e.target.value };
                      onChange(next);
                    }}
                    placeholder="Question"
                    className="box-border h-10 w-full rounded-lg border border-border px-3 text-sm outline-none bg-white focus:border-accent"
                  />
                  <textarea
                    value={faq.answer}
                    onChange={(e) => {
                      const next = [...faqs];
                      next[index] = { ...next[index], answer: e.target.value };
                      onChange(next);
                    }}
                    placeholder="Answer"
                    rows={3}
                    className="w-full rounded-lg border border-border px-3 py-2 text-sm outline-none bg-white resize-none focus:border-accent"
                  />
                </div>
              </div>
          );
        }}
      />
      <button
        type="button"
        onClick={() => onChange([...faqs, { question: '', answer: '' }])}
        className="box-border mt-2.5 flex h-10 w-full items-center rounded-xl border-[1.5px] border-dashed border-border-strong px-3 text-left text-sm font-bold text-accent hover:bg-off transition-colors"
      >
        + Add FAQ
      </button>
    </div>
  );
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function CourseForm({
  mode,
  courseId,
  courseSlug,
  updatedAt,
  defaultValues,
  existingThumbnail,
  summary,
  onSubmit,
  isSubmitting,
  sidebarExtra,
}: CourseFormProps) {
  const form = useForm<CourseFormData>({
    resolver: zodResolver(courseSchema),
    defaultValues: {
      title: defaultValues?.title || '',
      shortDescription: defaultValues?.shortDescription || '',
      description: defaultValues?.description || '',
      categoryId: defaultValues?.categoryId || '',
      subCategoryId: defaultValues?.subCategoryId ?? null,
      type: defaultValues?.type || 'FREE',
      level: defaultValues?.level || 'BEGINNER',
      price: defaultValues?.price ?? undefined,
      compareAtPrice: defaultValues?.compareAtPrice ?? null,
      duration: defaultValues?.duration || '',
      instructorId: defaultValues?.instructorId ?? null,
      isFeatured: defaultValues?.isFeatured ?? false,
      status: defaultValues?.status || 'DRAFT',
      learningOutcomes: defaultValues?.learningOutcomes || [],
      highlights: defaultValues?.highlights || [],
      whoIsItFor: defaultValues?.whoIsItFor || [],
      entryRequirements: defaultValues?.entryRequirements || [],
      courseIncludes: defaultValues?.courseIncludes || [],
      faqs: defaultValues?.faqs || [],
    },
  });

  const { setValue, control } = form;

  const watchTitle = useWatch({ control, name: 'title' }) ?? '';
  const watchType = useWatch({ control, name: 'type' });
  const watchLevel = useWatch({ control, name: 'level' });
  const watchStatus = useWatch({ control, name: 'status' });
  const watchShortDesc = useWatch({ control, name: 'shortDescription' }) ?? '';
  const watchCategoryId = useWatch({ control, name: 'categoryId' });
  const watchInstructorId = useWatch({ control, name: 'instructorId' });
  const watchIsFeatured = useWatch({ control, name: 'isFeatured' }) ?? false;
  const watchPrice = useWatch({ control, name: 'price' }) ?? 0;
  const watchCompareAtPrice = useWatch({ control, name: 'compareAtPrice' });
  const listValues = {
    learningOutcomes: useWatch({ control, name: 'learningOutcomes' }) ?? [],
    highlights: useWatch({ control, name: 'highlights' }) ?? [],
    whoIsItFor: useWatch({ control, name: 'whoIsItFor' }) ?? [],
    entryRequirements: useWatch({ control, name: 'entryRequirements' }) ?? [],
    courseIncludes: useWatch({ control, name: 'courseIncludes' }) ?? [],
  };
  const watchedFaqs = useWatch({ control, name: 'faqs' }) ?? [];

  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [instructors, setInstructors] = useState<InstructorOption[]>([]);
  const [activeContentTab, setActiveContentTab] = useState<ContentTabKey>('learningOutcomes');
  const [instructorOn, setInstructorOn] = useState(!!defaultValues?.instructorId);

  useEffect(() => {
    apiGet<{ categories: (CategoryOption & { parentId: string | null })[] }>('/api/categories')
      .then((res) => setCategories(res.data.categories.filter((c) => !c.parentId)))
      .catch(() => setCategories([]));
    apiGet<{ instructors: InstructorOption[] }>('/api/instructors')
      .then((res) => setInstructors(res.data.instructors))
      .catch(() => setInstructors([]));
  }, []);

  const subCategories = useMemo(
    () => categories.find((c) => c.id === watchCategoryId)?.children ?? [],
    [categories, watchCategoryId],
  );

  const [thumbnailFile, setThumbnailFile] = useState<File | undefined>();
  const [previewUrl, setPreviewUrl] = useState<string | undefined>(
    getImageUrl(existingThumbnail) ?? undefined
  );
  const [thumbnailRemoved, setThumbnailRemoved] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return () => {
      if (thumbnailFile && previewUrl && !existingThumbnail) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [thumbnailFile, previewUrl, existingThumbnail]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (thumbnailFile && previewUrl) URL.revokeObjectURL(previewUrl);
    setThumbnailFile(file);
    setThumbnailRemoved(false);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const removeThumbnail = () => {
    if (thumbnailFile && previewUrl) URL.revokeObjectURL(previewUrl);
    setThumbnailFile(undefined);
    setPreviewUrl(undefined);
    // Only meaningful when a saved thumbnail exists; tells the backend to clear it.
    if (existingThumbnail) setThumbnailRemoved(true);
  };

  const isArchived = defaultValues?.status === 'ARCHIVED';

  const submitAs = (status: CourseFormData['status']) => {
    setValue('status', status);
    form.handleSubmit(async (data) => {
      const finalData: CourseFormData = {
        ...data,
        status,
        price: data.type === 'FREE' ? 0 : (data.price ?? 0),
        compareAtPrice: data.type === 'FREE' ? null : (data.compareAtPrice ?? null),
        instructorId: instructorOn ? (data.instructorId ?? null) : null,
      };
      await onSubmit(finalData, thumbnailFile, thumbnailRemoved);
    })();
  };

  const discountPercent =
    watchType === 'PAID' && watchCompareAtPrice && watchCompareAtPrice > watchPrice
      ? Math.round(((watchCompareAtPrice - watchPrice) / watchCompareAtPrice) * 100)
      : null;

  const activeTab = CONTENT_TABS.find((t) => t.key === activeContentTab)!;

  return (
    <Form {...form}>
      <div>
        {/* ── Header ── */}
        <div className="flex items-end justify-between gap-4 flex-wrap">
          <div>
            <div className="flex items-center flex-wrap gap-x-2.5 gap-y-1">
              <h1 className="text-[30px] font-extrabold tracking-[-0.03em] text-ink">
                {mode === 'create' ? 'Create course' : (watchTitle || 'Edit course')}
              </h1>
              <StatusPill status={watchStatus} />
            </div>
            {mode === 'edit' && updatedAt && (
              <p className="text-sm text-subtle mt-1">Last saved {formatRelativeTime(updatedAt)}</p>
            )}
          </div>
          <div className="flex items-center flex-wrap gap-2">
            {mode === 'edit' && courseId ? (
              <a
                href={`/admin/courses/${courseId}/preview`}
                target="_blank"
                rel="noreferrer"
                className={cn(buttonVariants({ variant: 'outline-light', size: 'md' }), 'bg-white')}
              >
                Preview <ExternalLink className="h-3.5 w-3.5" />
              </a>
            ) : (
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <span className={cn(buttonVariants({ variant: 'outline-light', size: 'md' }), 'bg-white text-faint cursor-not-allowed select-none hover:bg-white')}>
                        Preview <ExternalLink className="h-3.5 w-3.5" />
                      </span>
                    }
                  />
                  <TooltipContent>Save the course first to preview it</TooltipContent>
                </Tooltip>
              </TooltipProvider>
            )}
            {isArchived ? (
              // An archived course keeps its status; unarchive it to publish or draft it.
              <Button
                type="button"
                variant="primary"
                disabled={isSubmitting}
                onClick={() => submitAs('ARCHIVED')}
              >
                {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
                Save changes
              </Button>
            ) : (
              <>
                <Button
                  type="button"
                  variant="outline"
                  disabled={isSubmitting}
                  onClick={() => submitAs('DRAFT')}
                >
                  {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
                  Save draft
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  disabled={isSubmitting}
                  onClick={() => submitAs('PUBLISHED')}
                >
                  {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
                  Save &amp; publish
                </Button>
              </>
            )}
          </div>
        </div>

        {/* ── Tabs ── */}
        <div className="flex gap-1 border-b-[1.5px] border-border mt-4">
          <span className="px-3.5 py-2.5 text-sm font-bold border-b-[2.5px] border-accent -mb-px text-ink">
            Details
          </span>
          {mode === 'edit' && courseId ? (
            <Link href={`/admin/courses/${courseId}/builder`} className="px-3.5 py-2.5 text-sm font-semibold text-faint hover:text-ink transition-colors">
              Curriculum
            </Link>
          ) : (
            <span className="px-3.5 py-2.5 text-sm font-semibold text-faint/50 cursor-not-allowed" title="Save the course first">
              Curriculum
            </span>
          )}
        </div>

        {/* ── Body ── */}
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] gap-4 mt-4 items-start">

          {/* ── Left column ── */}
          <div className="flex flex-col gap-3.5 min-w-0">

            {/* Basics */}
            <div className="bg-white border border-border rounded-2xl p-5">
              <h2 className="text-[17px] font-extrabold text-ink">Basics</h2>
              <div className="flex flex-col gap-3.5 mt-3.5">
                <FormField
                  control={control}
                  name="title"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Course title</FormLabel>
                      <FormControl>
                        <Input placeholder="Advanced Leadership" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <div className="flex flex-col gap-1.5">
                  <label className="text-[13px] font-bold text-ink">URL</label>
                  <div className="box-border flex h-10 rounded-xl border-[1.5px] border-border-strong overflow-hidden">
                    <span className="flex items-center bg-header px-3 text-sm text-subtle whitespace-nowrap">
                      altitudelearninglab.com/courses/
                    </span>
                    {/* TODO(data): custom slug editing isn't supported by the
                        API yet — the backend always derives the slug from
                        the title. Shown read-only so admins can see what the
                        public URL will be. */}
                    <input
                      readOnly
                      value={slugify(watchTitle) || 'your-course-title'}
                      className="h-full flex-1 min-w-0 px-3 text-sm bg-off text-subtle outline-none"
                    />
                  </div>
                </div>

                <FormField
                  control={control}
                  name="shortDescription"
                  render={({ field }) => (
                    <FormItem>
                      <div className="flex items-center justify-between">
                        <FormLabel>Short description</FormLabel>
                        <span className={cn('text-xs tabular-nums', watchShortDesc.length > 200 ? 'text-danger' : 'text-faint')}>
                          Shown on course cards · {watchShortDesc.length}/200
                        </span>
                      </div>
                      <FormControl>
                        <Textarea placeholder="Lead teams through change with confidence and clarity." maxLength={200} className="resize-none min-h-16" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={control}
                  name="description"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Full description</FormLabel>
                      <FormControl>
                        <Textarea placeholder="Great leaders aren't born, they're built…" className="resize-none min-h-32" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
            </div>

            {/* Category & level */}
            <div className="bg-white border border-border rounded-2xl p-5">
              <h2 className="text-[17px] font-extrabold text-ink">Category &amp; level</h2>
              <div className="grid sm:grid-cols-3 gap-3.5 mt-3.5">
                <FormField
                  control={control}
                  name="categoryId"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Category</FormLabel>
                      <Select
                        value={field.value}
                        onValueChange={(v) => { field.onChange(v ?? ''); setValue('subCategoryId', null); }}
                        items={[{ value: '', label: 'Select a category' }, ...categories.map((c) => ({ value: c.id, label: c.name }))]}
                      >
                        <SelectTrigger className="w-full bg-white">
                          <SelectValue placeholder="Select a category" />
                        </SelectTrigger>
                        <SelectContent>
                          {categories.map((c) => (
                            <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={control}
                  name="subCategoryId"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Sub-category</FormLabel>
                      <Select
                        value={field.value ?? ''}
                        onValueChange={(v) => field.onChange(v || null)}
                        disabled={subCategories.length === 0}
                        items={[{ value: '', label: 'None' }, ...subCategories.map((s) => ({ value: s.id, label: s.name }))]}
                      >
                        <SelectTrigger className="w-full bg-white">
                          <SelectValue placeholder={subCategories.length === 0 ? 'No sub-categories' : 'None'} />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="">None</SelectItem>
                          {subCategories.map((s) => (
                            <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </FormItem>
                  )}
                />

                <FormField
                  control={control}
                  name="duration"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Duration</FormLabel>
                      <FormControl>
                        <Input placeholder="6 weeks" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              <p className="text-[13px] font-bold text-ink mt-3.5">Level</p>
              <div className="flex gap-1.5 mt-1.5 flex-wrap">
                {LEVELS.map((lvl) => (
                  <Button
                    key={lvl.value}
                    type="button"
                    variant={watchLevel === lvl.value ? 'dark' : 'outline-light'}
                    onClick={() => setValue('level', lvl.value)}
                    className={watchLevel === lvl.value ? undefined : 'bg-white'}
                  >
                    {lvl.label}
                  </Button>
                ))}
              </div>
            </div>

            {/* Pricing */}
            <div className="bg-white border border-border rounded-2xl p-5">
              <h2 className="text-[17px] font-extrabold text-ink">Pricing</h2>
              <div className="box-border inline-flex h-10 gap-1.5 mt-3.5 bg-off rounded-xl p-[3px] w-max">
                {(['FREE', 'PAID'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setValue('type', t)}
                    className={cn(
                      'box-border inline-flex h-8 items-center justify-center rounded-lg px-4 text-sm font-bold transition-colors',
                      watchType === t ? 'bg-white text-ink shadow-sm' : 'text-muted hover:text-ink',
                    )}
                  >
                    {t === 'FREE' ? 'Free' : 'Paid'}
                  </button>
                ))}
              </div>

              {watchType === 'PAID' ? (
                <>
                  <div className="grid sm:grid-cols-2 gap-3.5 mt-3.5">
                    <FormField
                      control={control}
                      name="price"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Price</FormLabel>
                          <div className="box-border flex h-10 rounded-xl border-[1.5px] border-border-strong overflow-hidden focus-within:border-accent">
                            <span className="flex items-center bg-header px-3 text-sm text-subtle">USD</span>
                            <input
                              type="number" min="0" step="0.01" placeholder="0.00"
                              value={field.value ?? ''}
                              onChange={(e) => { const raw = e.target.value; field.onChange(raw === '' ? undefined : (isNaN(e.target.valueAsNumber) ? undefined : e.target.valueAsNumber)); }}
                              className="h-full flex-1 min-w-0 px-3 text-sm outline-none"
                            />
                          </div>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={control}
                      name="compareAtPrice"
                      render={({ field }) => (
                        <FormItem>
                          <div className="flex items-baseline gap-1.5">
                            <FormLabel>Compare-at price</FormLabel>
                            <span className="text-xs text-faint font-medium">Optional, shown crossed out</span>
                          </div>
                          <div className="box-border flex h-10 rounded-xl border-[1.5px] border-border-strong overflow-hidden focus-within:border-accent">
                            <span className="flex items-center bg-header px-3 text-sm text-subtle">USD</span>
                            <input
                              type="number" min="0" step="0.01" placeholder="199.00"
                              value={field.value ?? ''}
                              onChange={(e) => { const raw = e.target.value; field.onChange(raw === '' ? null : (isNaN(e.target.valueAsNumber) ? null : e.target.valueAsNumber)); }}
                              className="h-full flex-1 min-w-0 px-3 text-sm outline-none"
                            />
                          </div>
                        </FormItem>
                      )}
                    />
                  </div>
                  <div className="mt-3 flex items-center gap-2.5 flex-wrap bg-off rounded-xl px-3.5 py-2.5 text-sm text-body">
                    Course page preview:
                    <b className="text-base text-ink">{formatPrice(watchPrice)}</b>
                    {discountPercent != null && (
                      <>
                        <span className="text-faint line-through">{formatPrice(watchCompareAtPrice!)}</span>
                        <span className="bg-sun rounded px-1.5 py-0.5 text-[11px] font-extrabold">{discountPercent}% OFF</span>
                      </>
                    )}
                  </div>
                </>
              ) : (
                <p className="mt-3 text-sm text-muted">Learners can enrol without payment.</p>
              )}
            </div>

            {/* Instructor */}
            <div className="bg-white border border-border rounded-2xl p-5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-[17px] font-extrabold text-ink">Instructor</h2>
                  <p className="text-[13px] text-subtle mt-0.5">Optional. When off, the instructor section is hidden on the course page.</p>
                </div>
                <Toggle
                  checked={instructorOn}
                  onChange={(checked) => {
                    setInstructorOn(checked);
                    if (!checked) setValue('instructorId', null);
                  }}
                />
              </div>
              {instructorOn && (
                <>
                  <div className="mt-3.5">
                    <Select
                      value={watchInstructorId ?? ''}
                      onValueChange={(v) => setValue('instructorId', v || null)}
                      items={[{ value: '', label: 'Select an instructor' }, ...instructors.map((i) => ({ value: i.id, label: i.name }))]}
                    >
                      <SelectTrigger className="w-full bg-white">
                        <SelectValue placeholder="Select an instructor" />
                      </SelectTrigger>
                      <SelectContent>
                        {instructors.map((i) => (
                          <SelectItem key={i.id} value={i.id}>{i.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <Link href="/admin/instructors" className="inline-block mt-2.5 text-sm font-bold text-accent hover:text-accent-hover transition-colors">
                    Manage instructor profiles →
                  </Link>
                </>
              )}
            </div>

            {/* Course page content */}
            <div className="bg-white border border-border rounded-2xl p-5">
              <h2 className="text-[17px] font-extrabold text-ink">Course page content</h2>
              <p className="text-[13px] text-subtle mt-0.5">Each list appears as its own section on the public course page.</p>
              <div className="flex gap-1.5 flex-wrap mt-3.5">
                {CONTENT_TABS.map((tab) => (
                  <Chip
                    key={tab.key}
                    label={tab.label}
                    active={activeContentTab === tab.key}
                    onClick={() => setActiveContentTab(tab.key)}
                  />
                ))}
              </div>
              <div className="mt-3.5">
                {activeContentTab === 'faqs' ? (
                  <FaqListEditor faqs={watchedFaqs} onChange={(next) => setValue('faqs', next)} />
                ) : (
                  <StringListEditor
                    items={listValues[activeContentTab]}
                    placeholder={activeTab.placeholder}
                    addLabel={activeTab.add}
                    onChange={(next) => setValue(activeContentTab, next)}
                  />
                )}
              </div>
            </div>
          </div>

          {/* ── Right column (sticky sidebar) ── */}
          <div className="flex flex-col gap-3.5 lg:sticky lg:top-[90px]">

            {/* Publishing */}
            <div className="bg-white border border-border rounded-2xl p-5">
              <h2 className="text-base font-extrabold text-ink">Publishing</h2>
              <FormField
                control={control}
                name="status"
                render={({ field }) => (
                  <FormItem className="mt-3">
                    <FormLabel>Status</FormLabel>
                    <Select
                      value={field.value}
                      disabled={isArchived}
                      onValueChange={(v) => v && field.onChange(v)}
                      items={[
                        { value: 'PUBLISHED', label: 'Published' },
                        { value: 'DRAFT', label: 'Draft' },
                        { value: 'UNPUBLISHED', label: 'Unpublished' },
                        ...(isArchived ? [{ value: 'ARCHIVED', label: 'Archived' }] : []),
                      ]}
                    >
                      <SelectTrigger className="w-full bg-white">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="PUBLISHED">Published</SelectItem>
                        <SelectItem value="DRAFT">Draft</SelectItem>
                        <SelectItem value="UNPUBLISHED">Unpublished</SelectItem>
                        {isArchived && <SelectItem value="ARCHIVED">Archived</SelectItem>}
                      </SelectContent>
                    </Select>
                    {isArchived && (
                      <p className="text-xs text-subtle mt-1.5">
                        Archived courses are hidden from learners who haven&apos;t enrolled. Use Unarchive below to change the status.
                      </p>
                    )}
                  </FormItem>
                )}
              />
              <div className="flex items-center gap-3 mt-3.5 pt-3.5 border-t border-[#EEF2F8]">
                <div className="flex-1">
                  <p className="text-sm font-bold text-ink">Featured course</p>
                  <p className="text-xs text-subtle mt-0.5">Shown in &quot;Featured courses&quot; on the home page</p>
                </div>
                <Toggle checked={watchIsFeatured} onChange={(v) => setValue('isFeatured', v)} />
              </div>
            </div>

            {sidebarExtra}

            {/* Course image */}
            <div className="bg-white border border-border rounded-2xl p-5">
              <h2 className="text-base font-extrabold text-ink">Course image</h2>
              <div
                role="button"
                tabIndex={0}
                onClick={() => fileInputRef.current?.click()}
                onKeyDown={(e) => e.key === 'Enter' && fileInputRef.current?.click()}
                className="mt-3 cursor-pointer rounded-2xl border border-border bg-off overflow-hidden aspect-[16/10]"
              >
                {previewUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={previewUrl} alt="Course thumbnail preview" className="w-full h-full object-cover" />
                ) : (
                  <div className="flex flex-col items-center justify-center gap-2 h-full text-faint">
                    <Upload className="h-5 w-5" />
                    <span className="text-xs font-semibold">Click to upload image</span>
                  </div>
                )}
              </div>
              <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleFileChange} />
              <div className="flex gap-2 mt-2.5">
                <Button type="button" variant="outline" onClick={() => fileInputRef.current?.click()} className="flex-1 bg-white">
                  Replace
                </Button>
                {previewUrl && (
                  <Button type="button" variant="outline-light" onClick={removeThumbnail} className="bg-white text-danger hover:bg-danger-bg">
                    Remove
                  </Button>
                )}
              </div>
              <p className="text-xs text-faint mt-2">Used on cards, the course page and the price card. 1600×1000 recommended.</p>
            </div>

            {/* Summary tiles */}
            <div className="bg-tint rounded-2xl p-4 grid grid-cols-2 gap-3">
              <div>
                <div className="text-[22px] font-extrabold text-ink">{summary?.modules ?? 0}</div>
                <div className="text-xs text-body">Modules</div>
              </div>
              <div>
                <div className="text-[22px] font-extrabold text-ink">{summary?.lessons ?? 0}</div>
                <div className="text-xs text-body">Lessons</div>
              </div>
              <div>
                <div className="text-[22px] font-extrabold text-ink">{formatMinutes(summary?.minutes ?? 0)}</div>
                <div className="text-xs text-body">Total duration</div>
              </div>
              <div>
                <div className="text-[22px] font-extrabold text-ink">{summary?.quizzes ?? 0}</div>
                <div className="text-xs text-body">Quizzes</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Form>
  );
}
