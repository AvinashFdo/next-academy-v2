'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical, Loader2, X } from 'lucide-react';
import { apiGet, apiPost, apiPatch, apiDelete } from '@/lib/api';
import { cn, slugify } from '@/lib/utils';
import LoadingSpinner from '@/components/common/LoadingSpinner';
import ErrorMessage from '@/components/common/ErrorMessage';
import ConfirmModal from '@/components/common/ConfirmModal';
import { Button } from '@/components/ui/button';

// ─── Types ────────────────────────────────────────────────────────────────────

interface CategoryRow {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  color: string;
  order: number;
  parentId: string | null;
  _count: { courses: number; children: number };
}

// Pastels from the brand palette (the first four) plus softer neighbours, so category cards can be told apart.
const COLOR_SWATCHES = [
  '#DCEAFB', '#FFF1D6', '#E9E4FB', '#DDF1E6',
  '#D5ECF7', '#D3EEEA', '#E6F1CF', '#FFE3D1',
  '#FBE0E6', '#DDE3FA', '#F1E8DA', '#E4E9F2',
];

function extractError(err: unknown, fallback: string): string {
  return (err as { response?: { data?: { error?: string } } })?.response?.data?.error ?? fallback;
}

// ─── CategoryListItem (sortable) ────────────────────────────────────────────────
// Module-scope, never defined inside the page render — an inline component
// definition gets a new identity every render and React would remount it,
// breaking both drag state and input focus (see the CourseForm.tsx fix).

interface CategoryListItemProps {
  category: CategoryRow;
  subCount: number;
  selected: boolean;
  onSelect: () => void;
}

function CategoryListItem({ category, subCount, selected, onSelect }: CategoryListItemProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: category.id });
  const style = { transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.5 : 1 };

  return (
    <div
      ref={setNodeRef}
      style={style}
      onClick={onSelect}
      className={cn(
        'flex items-center gap-3 px-4 py-3 border-b border-[#F1F4F9] last:border-b-0 cursor-pointer border-l-[3px] transition-colors',
        selected ? 'bg-tint border-l-accent' : 'bg-white border-l-transparent hover:bg-off',
      )}
    >
      <button
        type="button"
        {...attributes}
        {...listeners}
        onClick={(e) => e.stopPropagation()}
        className="box-border inline-flex size-8 shrink-0 items-center justify-center rounded-[9px] text-border-strong hover:text-faint cursor-grab active:cursor-grabbing touch-none"
        aria-label="Drag to reorder category"
      >
        <GripVertical className="h-4 w-4" />
      </button>
      <span className="shrink-0 w-[30px] h-[30px] rounded-[9px]" style={{ background: category.color }} />
      <div className="flex-1 min-w-0">
        <div className="font-bold text-sm truncate">{category.name}</div>
        <div className="text-xs text-subtle">
          {category._count.courses} course{category._count.courses === 1 ? '' : 's'} · {subCount} sub-categor{subCount === 1 ? 'y' : 'ies'}
        </div>
      </div>
    </div>
  );
}

// ─── SubCategoryRow (sortable) ──────────────────────────────────────────────────

interface SubCategoryRowProps {
  sub: CategoryRow;
  onRename: (id: string, name: string) => void;
  onRemove: (sub: CategoryRow) => void;
}

function SubCategoryRow({ sub, onRename, onRemove }: SubCategoryRowProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: sub.id });
  const style = { transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.5 : 1 };

  const [isRenaming, setIsRenaming] = useState(false);
  const [value, setValue] = useState(sub.name);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setValue(sub.name);
  }, [sub.name]);

  const submit = () => {
    const trimmed = value.trim();
    setIsRenaming(false);
    if (!trimmed || trimmed === sub.name) { setValue(sub.name); return; }
    onRename(sub.id, trimmed);
  };

  return (
    <div ref={setNodeRef} style={style} className="flex items-center gap-2.5 border border-border rounded-[11px] px-3 py-2.5 text-sm">
      <button
        type="button"
        {...attributes}
        {...listeners}
        className="box-border inline-flex size-8 shrink-0 items-center justify-center rounded-[9px] text-border-strong hover:text-faint cursor-grab active:cursor-grabbing touch-none"
        aria-label="Drag to reorder sub-category"
      >
        <GripVertical className="h-4 w-4" />
      </button>
      {isRenaming ? (
        <input
          autoFocus
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onBlur={submit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
            if (e.key === 'Escape') { setValue(sub.name); setIsRenaming(false); }
          }}
          className="box-border h-8 flex-1 min-w-0 font-semibold outline-none border-b-[1.5px] border-accent bg-transparent"
        />
      ) : (
        <button type="button" onClick={() => setIsRenaming(true)} className="flex-1 min-w-0 text-left font-semibold hover:text-accent transition-colors truncate">
          {sub.name}
        </button>
      )}
      {/* TODO(data): the admin categories list only counts courses linked via
          categoryId, not subCategoryId, so an accurate per-sub-category
          course count isn't available from this endpoint. */}
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={`Remove ${sub.name}`}
        onClick={() => onRemove(sub)}
        className="shrink-0 text-faint hover:text-danger"
      >
        <X className="size-4" />
      </Button>
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function AdminCategoriesPage() {
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fetchKey, setFetchKey] = useState(0);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [isAddingCategory, setIsAddingCategory] = useState(false);
  const [isAddingSub, setIsAddingSub] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [deleteCategoryTarget, setDeleteCategoryTarget] = useState<CategoryRow | null>(null);
  const [isDeletingCategory, setIsDeletingCategory] = useState(false);
  const [deleteSubTarget, setDeleteSubTarget] = useState<CategoryRow | null>(null);
  const [isDeletingSub, setIsDeletingSub] = useState(false);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [color, setColor] = useState(COLOR_SWATCHES[0]);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));

  // ── Fetch ──────────────────────────────────────────────────────────────────
  useEffect(() => {
    let active = true;

    const load = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const res = await apiGet<{ categories: CategoryRow[] }>('/api/categories/admin');
        if (!active) return;
        setCategories(res.data.categories);
        setSelectedId((prev) => {
          const topLevel = res.data.categories.filter((c) => !c.parentId);
          if (prev && topLevel.some((c) => c.id === prev)) return prev;
          return topLevel[0]?.id ?? null;
        });
      } catch {
        if (active) setError('Failed to load categories.');
      } finally {
        if (active) setIsLoading(false);
      }
    };

    load();
    return () => { active = false; };
  }, [fetchKey]);

  const topLevel = categories.filter((c) => !c.parentId);
  const selected = topLevel.find((c) => c.id === selectedId) ?? null;
  const subCategories = selected ? categories.filter((c) => c.parentId === selected.id) : [];

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setName(selected?.name ?? '');
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDescription(selected?.description ?? '');
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setColor(selected?.color ?? COLOR_SWATCHES[0]);
  }, [selected?.id]);

  // ── Reorder top-level categories ─────────────────────────────────────────────
  const handleDragEndTopLevel = async (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = topLevel.findIndex((c) => c.id === active.id);
    const newIndex = topLevel.findIndex((c) => c.id === over.id);
    if (oldIndex === -1 || newIndex === -1) return;
    const reordered = arrayMove(topLevel, oldIndex, newIndex);
    setCategories((prev) => {
      const others = prev.filter((c) => c.parentId);
      return [...reordered.map((c, i) => ({ ...c, order: i })), ...others];
    });
    try {
      await apiPatch('/api/categories/reorder', { orders: reordered.map((c, i) => ({ id: c.id, order: i })) });
    } catch {
      toast.error('Failed to save category order', { duration: 6000 });
    }
  };

  // ── Reorder sub-categories ────────────────────────────────────────────────────
  const handleDragEndSub = async (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id || !selected) return;
    const oldIndex = subCategories.findIndex((c) => c.id === active.id);
    const newIndex = subCategories.findIndex((c) => c.id === over.id);
    if (oldIndex === -1 || newIndex === -1) return;
    const reordered = arrayMove(subCategories, oldIndex, newIndex);
    setCategories((prev) => {
      const others = prev.filter((c) => c.parentId !== selected.id);
      return [...others, ...reordered.map((c, i) => ({ ...c, order: i }))];
    });
    try {
      await apiPatch('/api/categories/reorder', { orders: reordered.map((c, i) => ({ id: c.id, order: i })) });
    } catch {
      toast.error('Failed to save sub-category order', { duration: 6000 });
    }
  };

  // ── Create / save / delete category ──────────────────────────────────────────
  const handleNewCategory = async () => {
    setIsAddingCategory(true);
    try {
      const res = await apiPost<{ category: CategoryRow }>('/api/categories', { name: 'New category' });
      // createCategory doesn't include `_count` in its response (it's a
      // brand new row, so both counts are trivially 0) — fill it in so
      // CategoryListItem's `category._count.courses` read doesn't crash.
      const created: CategoryRow = { ...res.data.category, _count: { courses: 0, children: 0 } };
      setCategories((prev) => [...prev, created]);
      setSelectedId(created.id);
    } catch (err: unknown) {
      toast.error(extractError(err, 'Failed to create category'), { duration: 6000 });
    } finally {
      setIsAddingCategory(false);
    }
  };

  const handleSaveCategory = async () => {
    if (!selected) return;
    if (!name.trim()) { toast.error('Category name is required', { duration: 6000 }); return; }
    setIsSaving(true);
    try {
      const res = await apiPatch<{ category: CategoryRow }>(`/api/categories/${selected.id}`, {
        name: name.trim(),
        description: description.trim() || null,
        color,
      });
      // updateCategory's response has no `_count` either — merge only the
      // fields that were actually edited, so the existing counts survive.
      const { name: savedName, slug, description: savedDescription, color: savedColor } = res.data.category;
      setCategories((prev) => prev.map((c) => (c.id === selected.id
        ? { ...c, name: savedName, slug, description: savedDescription, color: savedColor }
        : c)));
      toast.success('Category saved');
    } catch (err: unknown) {
      toast.error(extractError(err, 'Failed to save category'), { duration: 6000 });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteCategory = async () => {
    if (!deleteCategoryTarget) return;
    setIsDeletingCategory(true);
    try {
      await apiDelete(`/api/categories/${deleteCategoryTarget.id}`);
      toast.success('Category deleted');
      setCategories((prev) => prev.filter((c) => c.id !== deleteCategoryTarget.id));
      setDeleteCategoryTarget(null);
      setSelectedId(null);
    } catch (err: unknown) {
      toast.error(extractError(err, 'Failed to delete category'), { duration: 6000 });
    } finally {
      setIsDeletingCategory(false);
    }
  };

  // ── Sub-categories ────────────────────────────────────────────────────────────
  const handleAddSubCategory = async () => {
    if (!selected) return;
    setIsAddingSub(true);
    try {
      const res = await apiPost<{ category: CategoryRow }>('/api/categories', {
        name: 'New sub-category',
        parentId: selected.id,
      });
      const created: CategoryRow = { ...res.data.category, _count: { courses: 0, children: 0 } };
      setCategories((prev) => [...prev, created]);
    } catch (err: unknown) {
      toast.error(extractError(err, 'Failed to add sub-category'), { duration: 6000 });
    } finally {
      setIsAddingSub(false);
    }
  };

  const handleRenameSubCategory = async (id: string, newName: string) => {
    setCategories((prev) => prev.map((c) => (c.id === id ? { ...c, name: newName } : c)));
    try {
      await apiPatch(`/api/categories/${id}`, { name: newName });
    } catch {
      toast.error('Failed to rename sub-category', { duration: 6000 });
    }
  };

  const handleDeleteSubCategory = async () => {
    if (!deleteSubTarget) return;
    setIsDeletingSub(true);
    try {
      await apiDelete(`/api/categories/${deleteSubTarget.id}`);
      toast.success('Sub-category deleted');
      setCategories((prev) => prev.filter((c) => c.id !== deleteSubTarget.id));
      setDeleteSubTarget(null);
    } catch (err: unknown) {
      toast.error(extractError(err, 'Failed to delete sub-category'), { duration: 6000 });
    } finally {
      setIsDeletingSub(false);
    }
  };

  // ── Loading / error ────────────────────────────────────────────────────────
  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-64">
        <LoadingSpinner />
      </div>
    );
  }

  if (error) {
    return <ErrorMessage message={error} onRetry={() => setFetchKey((k) => k + 1)} />;
  }

  return (
    <div>
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-[30px] font-extrabold tracking-[-0.03em] text-ink">Categories</h1>
          <p className="text-sm text-subtle mt-1">Drive the &quot;Explore courses&quot; menu and catalogue filters</p>
        </div>
        <Button type="button" variant="primary" disabled={isAddingCategory} onClick={handleNewCategory}>
          {isAddingCategory && <Loader2 className="h-4 w-4 animate-spin" />}
          + New category
        </Button>
      </div>

      <div className="flex gap-[18px] mt-4 flex-wrap items-start">
        <div className="flex-[0_1_360px] min-w-[280px] bg-white border border-border rounded-[20px] overflow-hidden">
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEndTopLevel}>
            <SortableContext items={topLevel.map((c) => c.id)} strategy={verticalListSortingStrategy}>
              {topLevel.map((c) => (
                <CategoryListItem
                  key={c.id}
                  category={c}
                  subCount={categories.filter((s) => s.parentId === c.id).length}
                  selected={selectedId === c.id}
                  onSelect={() => setSelectedId(c.id)}
                />
              ))}
            </SortableContext>
          </DndContext>
          {topLevel.length === 0 && (
            <p className="px-4 py-6 text-sm text-faint text-center">No categories yet</p>
          )}
        </div>

        {selected ? (
          <div className="flex-1 min-w-0 bg-white border border-border rounded-[20px] p-[22px]">
            <div className="font-extrabold text-[17px]">Edit category</div>
            <div className="grid gap-3.5 mt-3.5" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }}>
              <label className="flex flex-col gap-1.5 text-[13px] font-bold text-ink">
                Name
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="box-border h-10 text-sm px-3 border-[1.5px] border-border-strong rounded-[11px] outline-none focus:border-accent"
                />
              </label>
              <label className="flex flex-col gap-1.5 text-[13px] font-bold text-ink">
                Slug
                {/* TODO(data): the backend always derives the slug from the
                    name on save — there's no custom-slug field on Category
                    yet. Shown read-only so admins can see the public URL. */}
                <input
                  readOnly
                  value={slugify(name) || selected.slug}
                  className="box-border h-10 text-sm px-3 border-[1.5px] border-border-strong rounded-[11px] bg-off text-subtle outline-none"
                />
              </label>
            </div>

            <label className="flex flex-col gap-1.5 text-[13px] font-bold text-ink mt-3.5">
              <span>
                Description <span className="font-medium text-faint">Shown in the Explore courses menu and category page</span>
              </span>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={3}
                className="text-sm px-3 py-2.5 border-[1.5px] border-border-strong rounded-[10px] outline-none focus:border-accent resize-y min-h-[70px]"
              />
            </label>

            <div className="text-[13px] font-bold mt-3.5">Card colour</div>
            <div className="flex flex-wrap gap-2 mt-2">
              {COLOR_SWATCHES.map((swatch) => (
                <button
                  key={swatch}
                  type="button"
                  onClick={() => setColor(swatch)}
                  aria-label={`Use colour ${swatch}`}
                  className="w-[34px] h-[34px] rounded-[10px]"
                  style={{
                    background: swatch,
                    boxShadow: color === swatch ? '0 0 0 2px #fff, 0 0 0 4px #2F6FDB' : undefined,
                  }}
                />
              ))}
            </div>

            <div className="flex items-center justify-between mt-5">
              <div className="font-extrabold text-[15px]">Sub-categories</div>
              <button
                type="button"
                onClick={handleAddSubCategory}
                disabled={isAddingSub}
                className="text-[13px] font-bold text-accent hover:underline disabled:opacity-50"
              >
                {isAddingSub ? 'Adding…' : '+ Add sub-category'}
              </button>
            </div>
            <div className="flex flex-col gap-2 mt-2.5">
              <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEndSub}>
                <SortableContext items={subCategories.map((c) => c.id)} strategy={verticalListSortingStrategy}>
                  {subCategories.map((sub) => (
                    <SubCategoryRow
                      key={sub.id}
                      sub={sub}
                      onRename={handleRenameSubCategory}
                      onRemove={setDeleteSubTarget}
                    />
                  ))}
                </SortableContext>
              </DndContext>
              {subCategories.length === 0 && (
                <p className="text-sm text-faint">No sub-categories yet.</p>
              )}
            </div>

            <div className="flex justify-end gap-2 mt-5 pt-4 border-t border-[#EEF2F8]">
              <Button type="button" variant="outline-light" onClick={() => setDeleteCategoryTarget(selected)}>
                Delete
              </Button>
              <Button type="button" variant="primary" disabled={isSaving} onClick={handleSaveCategory}>
                {isSaving && <Loader2 className="h-4 w-4 animate-spin" />}
                Save category
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex-1 min-w-0 bg-white border border-border rounded-[20px] p-[22px] text-center text-sm text-muted">
            Select or create a category to edit it.
          </div>
        )}
      </div>

      <ConfirmModal
        open={!!deleteCategoryTarget}
        onOpenChange={(open) => { if (!open) setDeleteCategoryTarget(null); }}
        title="Delete category"
        description={deleteCategoryTarget ? `"${deleteCategoryTarget.name}" will be permanently deleted.` : undefined}
        confirmLabel="Delete"
        onConfirm={handleDeleteCategory}
        isLoading={isDeletingCategory}
        variant="danger"
      />

      <ConfirmModal
        open={!!deleteSubTarget}
        onOpenChange={(open) => { if (!open) setDeleteSubTarget(null); }}
        title="Delete sub-category"
        description={deleteSubTarget ? `"${deleteSubTarget.name}" will be permanently deleted.` : undefined}
        confirmLabel="Delete"
        onConfirm={handleDeleteSubCategory}
        isLoading={isDeletingSub}
        variant="danger"
      />
    </div>
  );
}
