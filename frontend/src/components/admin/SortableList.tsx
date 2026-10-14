'use client';

import { useState, type ReactNode } from 'react';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical } from 'lucide-react';

// One reorderable list, built the same way as the curriculum builder: a ⠿
// handle on the left of each row, pointer drag (after 4px), keyboard
// reordering (focus the handle, Space to lift, arrow keys to move, Space to
// drop) and a floating overlay while dragging. Rows are plain components; the
// list only needs each item's id and the new order when a drop changes it.

export interface SortableItemData {
  id: string;
}

/** The drag handle button. Same look as the builder's module and lesson handles. */
export function DragHandle({
  label,
  attributes,
  listeners,
}: {
  label: string;
  attributes?: object;
  listeners?: object;
}) {
  return (
    <button
      type="button"
      {...attributes}
      {...listeners}
      aria-label={label}
      className="touch-target box-border inline-flex size-8 shrink-0 items-center justify-center rounded-[9px] text-border-strong hover:text-faint cursor-grab active:cursor-grabbing touch-none"
    >
      <GripVertical className="size-4" />
    </button>
  );
}

function SortableRow<T extends SortableItemData>({
  item,
  index,
  handleLabel,
  className,
  children,
}: {
  item: T;
  index: number;
  handleLabel: (item: T, index: number) => string;
  className?: string;
  children: (handle: ReactNode) => ReactNode;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: item.id });
  return (
    <div
      ref={setNodeRef}
      className={className}
      style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.5 : 1 }}
    >
      {children(<DragHandle label={handleLabel(item, index)} attributes={attributes} listeners={listeners} />)}
    </div>
  );
}

export default function SortableList<T extends SortableItemData>({
  items,
  onReorder,
  renderItem,
  overlayLabel,
  handleLabel,
  rowClassName,
  disabled = false,
}: {
  items: T[];
  /** Called with the full list in its new order after a drop that changed it. */
  onReorder: (next: T[]) => void;
  /** Render one row; place `handle` where the drag handle should appear. */
  renderItem: (item: T, index: number, handle: ReactNode) => ReactNode;
  /** Text shown on the floating overlay while an item is being dragged. */
  overlayLabel: (item: T) => string;
  /** Accessible name of each row's drag handle. */
  handleLabel: (item: T, index: number) => string;
  /** Classes for each row's wrapper, e.g. "pb-2" for spacing between rows. */
  rowClassName?: string;
  /** Ignore drops (e.g. while a save is in progress). */
  disabled?: boolean;
}) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const onDragStart = (event: DragStartEvent) => setActiveId(String(event.active.id));
  const onDragEnd = (event: DragEndEvent) => {
    setActiveId(null);
    const { active, over } = event;
    if (disabled || !over || active.id === over.id) return;
    const from = items.findIndex((i) => i.id === active.id);
    const to = items.findIndex((i) => i.id === over.id);
    if (from === -1 || to === -1) return;
    onReorder(arrayMove(items, from, to));
  };

  const activeItem = items.find((i) => i.id === activeId) ?? null;

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onDragCancel={() => setActiveId(null)}
    >
      <SortableContext items={items.map((i) => i.id)} strategy={verticalListSortingStrategy}>
        {items.map((item, index) => (
          <SortableRow key={item.id} item={item} index={index} handleLabel={handleLabel} className={rowClassName}>
            {(handle) => renderItem(item, index, handle)}
          </SortableRow>
        ))}
      </SortableContext>
      <DragOverlay>
        {activeItem && (
          <div className="bg-white border border-border rounded-xl px-4 py-2.5 shadow-[0_30px_60px_-30px_rgba(20,35,70,.4)] font-bold text-sm">
            {overlayLabel(activeItem)}
          </div>
        )}
      </DragOverlay>
    </DndContext>
  );
}
