'use client';

import { useEffect, useRef, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { X, Plus, Upload, Loader2 } from 'lucide-react';
import { getImageUrl } from '@/lib/utils';
import { courseSchema, CourseFormData } from '@/lib/validations';
import {
  Form, FormField, FormItem, FormLabel, FormControl, FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';

interface CourseFormProps {
  defaultValues?: Partial<CourseFormData>;
  existingThumbnail?: string;
  onSubmit: (data: CourseFormData, thumbnail?: File) => Promise<void>;
  isSubmitting: boolean;
  submitLabel: string;
  onCancel: () => void;
}

export default function CourseForm({
  defaultValues,
  existingThumbnail,
  onSubmit,
  isSubmitting,
  submitLabel,
  onCancel,
}: CourseFormProps) {
  const form = useForm<CourseFormData>({
    resolver: zodResolver(courseSchema),
    defaultValues: {
      title: '',
      shortDescription: '',
      description: '',
      category: '',
      type: 'FREE',
      level: 'BEGINNER',
      price: 0,
      duration: '',
      instructor: '',
      status: 'DRAFT',
      learningOutcomes: [],
      ...defaultValues,
    },
  });

  const watchType = useWatch({ control: form.control, name: 'type' });
  const watchShortDesc = useWatch({ control: form.control, name: 'shortDescription' }) ?? '';
  const outcomes = useWatch({ control: form.control, name: 'learningOutcomes' }) ?? [];

  const [thumbnailFile, setThumbnailFile] = useState<File | undefined>();
  const [previewUrl, setPreviewUrl] = useState<string | undefined>(
    getImageUrl(existingThumbnail) ?? undefined
  );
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
    setPreviewUrl(URL.createObjectURL(file));
  };

  const handleSubmit = form.handleSubmit(async (data) => {
    const finalData: CourseFormData = {
      ...data,
      price: data.type === 'FREE' ? 0 : (data.price ?? 0),
    };
    await onSubmit(finalData, thumbnailFile);
  });

  const addOutcome = () => {
    form.setValue('learningOutcomes', [...outcomes, '']);
  };

  const removeOutcome = (index: number) => {
    form.setValue('learningOutcomes', outcomes.filter((_, i) => i !== index));
  };

  const updateOutcome = (index: number, value: string) => {
    const updated = [...outcomes];
    updated[index] = value;
    form.setValue('learningOutcomes', updated);
  };

  return (
    <Form {...form}>
      <form onSubmit={handleSubmit} className="grid lg:grid-cols-[1fr_300px] gap-x-8 gap-y-6">

        {/* ── Left column ── */}
        <div className="space-y-5">

          {/* Title */}
          <FormField
            control={form.control}
            name="title"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Title</FormLabel>
                <FormControl>
                  <Input placeholder="e.g. Introduction to TypeScript" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          {/* Short description */}
          <FormField
            control={form.control}
            name="shortDescription"
            render={({ field }) => (
              <FormItem>
                <div className="flex items-center justify-between">
                  <FormLabel>Short description</FormLabel>
                  <span className={`text-xs tabular-nums ${watchShortDesc.length > 160 ? 'text-red-500' : 'text-slate-400'}`}>
                    {watchShortDesc.length} / 160
                  </span>
                </div>
                <FormControl>
                  <Textarea
                    placeholder="A brief summary shown in course cards..."
                    maxLength={160}
                    className="resize-none min-h-[80px]"
                    {...field}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          {/* Description */}
          <FormField
            control={form.control}
            name="description"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Description</FormLabel>
                <FormControl>
                  <Textarea
                    placeholder="Full course description visible on the course detail page..."
                    className="resize-none min-h-32"
                    {...field}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          {/* Category */}
          <FormField
            control={form.control}
            name="category"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Category</FormLabel>
                <FormControl>
                  <Input placeholder="e.g. Technology, Business, Design" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          {/* Learning outcomes */}
          <div className="space-y-2">
            <label className="text-sm font-medium leading-none">Learning outcomes</label>
            <div className="space-y-2">
              {outcomes.map((outcome, index) => (
                <div key={index} className="flex gap-2">
                  <Input
                    value={outcome}
                    onChange={(e) => updateOutcome(index, e.target.value)}
                    placeholder={`What will learners be able to do?`}
                    className="flex-1"
                  />
                  <button
                    type="button"
                    onClick={() => removeOutcome(index)}
                    className="p-2 rounded-md text-slate-400 hover:text-red-500 hover:bg-red-50 transition-colors shrink-0"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={addOutcome}
              className="inline-flex items-center gap-1.5 text-sm text-brand-blue hover:text-brand-blue-vivid font-medium transition-colors"
            >
              <Plus className="h-3.5 w-3.5" />
              Add outcome
            </button>
          </div>
        </div>

        {/* ── Right column (sidebar) ── */}
        <div className="space-y-5">

          {/* Course type */}
          <FormField
            control={form.control}
            name="type"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Course type</FormLabel>
                <Select value={field.value} onValueChange={(v) => v && field.onChange(v)}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="FREE">Free</SelectItem>
                    <SelectItem value="PAID">Paid</SelectItem>
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />

          {/* Price — PAID only */}
          {watchType === 'PAID' && (
            <FormField
              control={form.control}
              name="price"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Price (USD)</FormLabel>
                  <FormControl>
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="0.00"
                      value={field.value ?? ''}
                      onChange={(e) => {
                        const n = e.target.valueAsNumber;
                        field.onChange(isNaN(n) ? 0 : n);
                      }}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          )}

          {/* Level */}
          <FormField
            control={form.control}
            name="level"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Level</FormLabel>
                <Select value={field.value} onValueChange={(v) => v && field.onChange(v)}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="BEGINNER">Beginner</SelectItem>
                    <SelectItem value="INTERMEDIATE">Intermediate</SelectItem>
                    <SelectItem value="ADVANCED">Advanced</SelectItem>
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />

          {/* Duration */}
          <FormField
            control={form.control}
            name="duration"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Duration</FormLabel>
                <FormControl>
                  <Input placeholder="e.g. 4 hours or 6 weeks" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          {/* Instructor */}
          <FormField
            control={form.control}
            name="instructor"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Instructor</FormLabel>
                <FormControl>
                  <Input placeholder="e.g. Jane Smith" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          {/* Status */}
          <FormField
            control={form.control}
            name="status"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Status</FormLabel>
                <Select value={field.value} onValueChange={(v) => v && field.onChange(v)}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="DRAFT">Draft</SelectItem>
                    <SelectItem value="PUBLISHED">Published</SelectItem>
                    <SelectItem value="UNPUBLISHED">Unpublished</SelectItem>
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />

          {/* Thumbnail */}
          <div className="space-y-2">
            <label className="text-sm font-medium leading-none">Thumbnail</label>
            <div
              role="button"
              tabIndex={0}
              onClick={() => fileInputRef.current?.click()}
              onKeyDown={(e) => e.key === 'Enter' && fileInputRef.current?.click()}
              className="cursor-pointer rounded-lg border-2 border-dashed border-[#E2E8F0] hover:border-brand-blue hover:bg-blue-50/30 transition-colors overflow-hidden"
            >
              {previewUrl ? (
                // Intentionally a plain <img>, not next/image: previewUrl is a
                // local blob: object URL from URL.createObjectURL() (the
                // file the admin just picked, before it's uploaded) — Next's
                // image optimizer can't fetch/optimize a blob: URL, so
                // next/image isn't applicable here.
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={previewUrl}
                  alt="Course thumbnail preview"
                  className="w-full h-40 object-cover"
                />
              ) : (
                <div className="flex flex-col items-center justify-center gap-2 py-8 text-slate-400">
                  <Upload className="h-5 w-5" />
                  <span className="text-xs">Click to upload image</span>
                </div>
              )}
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleFileChange}
            />
            {thumbnailFile && (
              <p className="text-xs text-slate-400 truncate">{thumbnailFile.name}</p>
            )}
          </div>
        </div>

        {/* ── Actions (full width) ── */}
        <div className="lg:col-span-2 flex items-center justify-end gap-3 pt-5 border-t border-[#E2E8F0]">
          <button
            type="button"
            onClick={onCancel}
            disabled={isSubmitting}
            className="px-4 py-2.5 text-sm font-semibold text-slate-700 border border-[#E2E8F0] rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-brand-blue rounded-lg hover:bg-brand-blue-vivid disabled:opacity-50 transition-colors"
          >
            {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
            {submitLabel}
          </button>
        </div>
      </form>
    </Form>
  );
}
