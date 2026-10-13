'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Check, ChevronLeft, ChevronDown, ChevronUp, FileQuestion, GripVertical, Loader2, X } from 'lucide-react';
import {
  DndContext, PointerSensor, KeyboardSensor, closestCenter, useSensor, useSensors, type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext, verticalListSortingStrategy, useSortable, sortableKeyboardCoordinates, arrayMove,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { apiGet, apiPost, apiPut, apiPatch, apiDelete } from '@/lib/api';
import { cn } from '@/lib/utils';
import LoadingSpinner from '@/components/common/LoadingSpinner';
import ErrorMessage from '@/components/common/ErrorMessage';
import ConfirmModal from '@/components/common/ConfirmModal';
import SegmentedTabs from '@/components/common/SegmentedTabs';
import Toggle from '@/components/common/Toggle';
import { Button } from '@/components/ui/button';

// ─── Types ────────────────────────────────────────────────────────────────────

type QuestionTypeValue = 'MCQ' | 'SHORT_ANSWER' | 'TRUE_FALSE' | 'FILL_BLANK' | 'DRAG_DROP';

const TYPE_OPTIONS: { value: QuestionTypeValue; label: string }[] = [
  { value: 'MCQ', label: 'Multiple choice' },
  { value: 'TRUE_FALSE', label: 'True / False' },
  { value: 'FILL_BLANK', label: 'Fill in the blanks' },
  { value: 'DRAG_DROP', label: 'Drag & drop' },
  { value: 'SHORT_ANSWER', label: 'Short answer' },
];

const TYPE_LABELS_UPPER: Record<QuestionTypeValue, string> = {
  MCQ: 'MULTIPLE CHOICE',
  SHORT_ANSWER: 'SHORT ANSWER',
  TRUE_FALSE: 'TRUE / FALSE',
  FILL_BLANK: 'FILL IN THE BLANKS',
  DRAG_DROP: 'DRAG & DROP',
};

interface OptionItem {
  id: string;
  text: string;
  isCorrect: boolean;
  order: number;
}

interface TrueFalseConfig {
  correct: boolean;
}

interface FillBlankConfig {
  template: string;
  blanks: { answers: string[] }[];
  caseSensitive: boolean;
  partialCredit: boolean;
}

interface DragDropConfig {
  zones: { id: string; label: string }[];
  items: { id: string; text: string; zoneId: string }[];
  partialCredit: boolean;
}

// SHORT_ANSWER: acceptedAnswers[0] is the primary answer (also stored as
// expectedAnswer for backward compatibility); the rest are alternatives.
interface ShortAnswerConfig {
  acceptedAnswers: string[];
  caseSensitive: boolean;
}

type QuestionConfig = TrueFalseConfig | FillBlankConfig | DragDropConfig | ShortAnswerConfig;

interface QuestionItem {
  id: string;
  text: string;
  type: QuestionTypeValue;
  order: number;
  expectedAnswer: string | null;
  config: QuestionConfig | null;
  options: OptionItem[];
}

interface QuizDetail {
  id: string;
  title: string;
  passMark: number;
  timeLimitMinutes: number | null;
  isHidden: boolean;
  questions: QuestionItem[];
}

interface LessonHeader {
  id: string;
  title: string;
}

interface EditorOption {
  id?: string;
  text: string;
  isCorrect: boolean;
}

function extractError(err: unknown, fallback: string): string {
  return (err as { response?: { data?: { error?: string } } })?.response?.data?.error ?? fallback;
}

// ─── QuestionListItem ───────────────────────────────────────────────────────────
// Module-scope, not defined inside the page render — an inline component
// definition gets a new identity on every render and React would remount
// it (see the CourseForm.tsx focus-loss fix from Stop 3).

interface QuestionListItemProps {
  question: QuestionItem;
  index: number;
  selected: boolean;
  isFirst: boolean;
  isLast: boolean;
  isMoving: boolean;
  onSelect: () => void;
  onMove: (direction: 'up' | 'down') => void;
}

function QuestionListItem({ question, index, selected, isFirst, isLast, isMoving, onSelect, onMove }: QuestionListItemProps) {
  return (
    <div
      onClick={onSelect}
      className={cn(
        'flex items-center gap-3 px-4 py-3 border-b border-[#F1F4F9] last:border-b-0 cursor-pointer border-l-[3px] transition-colors',
        selected ? 'bg-tint border-l-accent' : 'bg-white border-l-transparent hover:bg-off',
      )}
    >
      <div className="flex flex-col shrink-0" onClick={(e) => e.stopPropagation()}>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Move question up"
          onClick={() => onMove('up')}
          disabled={isFirst || isMoving}
          className="text-faint hover:text-ink disabled:opacity-30"
        >
          <ChevronUp className="h-3.5 w-3.5" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Move question down"
          onClick={() => onMove('down')}
          disabled={isLast || isMoving}
          className="text-faint hover:text-ink disabled:opacity-30"
        >
          <ChevronDown className="h-3.5 w-3.5" />
        </Button>
      </div>
      <span className="shrink-0 w-[26px] h-[26px] rounded-lg bg-white border border-border-strong grid place-items-center text-xs font-extrabold">
        {index + 1}
      </span>
      <div className="min-w-0">
        <div className="text-sm font-semibold leading-snug">{question.text}</div>
        <div className="text-[11px] font-bold text-muted mt-1">
          {TYPE_LABELS_UPPER[question.type]}
        </div>
      </div>
    </div>
  );
}

// ─── QuestionEditorPanel ────────────────────────────────────────────────────────

interface QuestionEditorPanelProps {
  question: QuestionItem | null;
  questionNumber: number | null;
  isSaving: boolean;
  onCreate: (payload: {
    text: string;
    type: QuestionTypeValue;
    options?: { text: string; isCorrect: boolean }[];
    expectedAnswer?: string;
    config?: QuestionConfig;
  }) => void;
  onUpdate: (
    questionId: string,
    text: string,
    type: QuestionTypeValue,
    options: EditorOption[],
    originalOptionIds: string[],
    expectedAnswer: string,
    config?: QuestionConfig,
  ) => void;
  onDelete: (question: QuestionItem) => void;
  onDuplicate: (question: QuestionItem) => void;
  isDuplicating: boolean;
}

const DEFAULT_OPTIONS: EditorOption[] = [{ text: '', isCorrect: false }, { text: '', isCorrect: false }];

interface FillBlankRow {
  answer: string;
  alsoAccept: string;
}

const BLANK_TOKEN = /\[blank\]/g;

function countBlankTokens(template: string): number {
  return (template.match(BLANK_TOKEN) ?? []).length;
}

interface DndZoneRow {
  id: string;
  label: string;
}

interface DndItemRow {
  id: string;
  text: string;
  zoneId: string | null;
}

const ZONE_TINTS = [
  { bg: 'bg-mint', ink: '#1F7A4E' },
  { bg: 'bg-butter', ink: '#8A5A00' },
  { bg: 'bg-lavender', ink: '#4B3AA8' },
  { bg: 'bg-tint-strong', ink: '#2F6FDB' },
];

function makeShortId(prefix: string): string {
  return `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

function createDefaultDndZones(): DndZoneRow[] {
  return [{ id: makeShortId('z'), label: '' }, { id: makeShortId('z'), label: '' }];
}

function createDefaultDndItems(): DndItemRow[] {
  return [{ id: makeShortId('i'), text: '', zoneId: null }, { id: makeShortId('i'), text: '', zoneId: null }];
}

// ─── SortableDndItemRow ─────────────────────────────────────────────────────
// Module-scope for the same reason as QuestionListItem (stable identity
// across re-renders so dnd-kit doesn't lose the drag in progress).

interface SortableDndItemRowProps {
  item: DndItemRow;
  zones: DndZoneRow[];
  onChangeText: (value: string) => void;
  onRemove: () => void;
  onPickZone: (zoneId: string) => void;
}

function SortableDndItemRow({ item, zones, onChangeText, onRemove, onPickZone }: SortableDndItemRowProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: item.id });
  const style = { transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.5 : 1 };
  const missing = !item.zoneId;

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        'border-[1.5px] rounded-xl px-3 py-2.5 flex flex-col gap-2 bg-white',
        missing ? 'border-danger' : 'border-border-strong',
      )}
    >
      <div className="flex items-center gap-2.5">
        <button type="button" {...attributes} {...listeners} aria-label="Drag to reorder item" className="box-border inline-flex size-8 items-center justify-center rounded-[9px] text-border-strong cursor-grab touch-none shrink-0">
          <GripVertical className="h-4 w-4" />
        </button>
        <input
          value={item.text}
          onChange={(e) => onChangeText(e.target.value)}
          placeholder="Item text"
          className="box-border h-8 flex-1 min-w-0 text-sm font-semibold outline-none bg-transparent"
        />
        <Button type="button" variant="ghost" size="icon-sm" aria-label="Remove item" onClick={onRemove} className="shrink-0 text-faint hover:text-danger">
          <X className="h-4 w-4" />
        </Button>
      </div>
      <div className="flex flex-wrap gap-1.5 items-center pl-[26px]">
        <span className="text-xs text-faint font-semibold">Goes in</span>
        {zones.map((zone, zi) => {
          const selected = item.zoneId === zone.id;
          const tint = ZONE_TINTS[zi % ZONE_TINTS.length];
          return (
            <button
              key={zone.id}
              type="button"
              onClick={() => onPickZone(zone.id)}
              style={selected ? { backgroundColor: tint.ink } : undefined}
              className={cn(
                'box-border inline-flex h-8 items-center text-xs font-bold px-3 rounded-full border-[1.5px] whitespace-nowrap transition-colors',
                selected ? 'text-white border-transparent' : 'bg-white border-border-strong text-body',
              )}
            >
              {zone.label || 'Untitled'}
            </button>
          );
        })}
        {missing && <span className="text-xs font-bold text-danger">Choose a zone</span>}
      </div>
    </div>
  );
}

function QuestionEditorPanel({
  question, questionNumber, isSaving, onCreate, onUpdate, onDelete, onDuplicate, isDuplicating,
}: QuestionEditorPanelProps) {
  const [type, setType] = useState<QuestionTypeValue>('MCQ');
  const [text, setText] = useState('');
  const [options, setOptions] = useState<EditorOption[]>(DEFAULT_OPTIONS);
  const [expectedAnswer, setExpectedAnswer] = useState('');
  const [shortAlsoAccept, setShortAlsoAccept] = useState('');
  const [shortCaseSensitive, setShortCaseSensitive] = useState(false);
  const [tfCorrect, setTfCorrect] = useState(true);
  const [fillTemplate, setFillTemplate] = useState('');
  const [fillBlanks, setFillBlanks] = useState<FillBlankRow[]>([]);
  const [fillCaseSensitive, setFillCaseSensitive] = useState(false);
  const [fillPartialCredit, setFillPartialCredit] = useState(false);
  const [dndZones, setDndZones] = useState<DndZoneRow[]>([]);
  const [dndItems, setDndItems] = useState<DndItemRow[]>([]);
  const [dndPartialCredit, setDndPartialCredit] = useState(false);
  const [pendingType, setPendingType] = useState<QuestionTypeValue | null>(null);

  const dndSensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setType(question?.type ?? 'MCQ');
    setText(question?.text ?? '');
    setExpectedAnswer(question?.expectedAnswer ?? '');
    if (question?.type === 'SHORT_ANSWER' && question.config) {
      const cfg = question.config as ShortAnswerConfig;
      const primary = (question.expectedAnswer ?? '').trim();
      setShortAlsoAccept(cfg.acceptedAnswers.filter((a) => a.trim() && a.trim() !== primary).join(', '));
      setShortCaseSensitive(cfg.caseSensitive);
    } else {
      setShortAlsoAccept('');
      setShortCaseSensitive(false);
    }
    setTfCorrect(question?.type === 'TRUE_FALSE' ? (question.config as TrueFalseConfig)?.correct ?? true : true);
    setOptions(
      question
        ? question.options.map((o) => ({ id: o.id, text: o.text, isCorrect: o.isCorrect }))
        : DEFAULT_OPTIONS,
    );
    if (question?.type === 'FILL_BLANK' && question.config) {
      const cfg = question.config as FillBlankConfig;
      setFillTemplate(cfg.template);
      setFillBlanks(cfg.blanks.map((b) => ({ answer: b.answers[0] ?? '', alsoAccept: b.answers.slice(1).join(', ') })));
      setFillCaseSensitive(cfg.caseSensitive);
      setFillPartialCredit(cfg.partialCredit);
    } else {
      setFillTemplate('');
      setFillBlanks([]);
      setFillCaseSensitive(false);
      setFillPartialCredit(false);
    }
    if (question?.type === 'DRAG_DROP' && question.config) {
      const cfg = question.config as DragDropConfig;
      setDndZones(cfg.zones.map((z) => ({ id: z.id, label: z.label })));
      setDndItems(cfg.items.map((it) => ({ id: it.id, text: it.text, zoneId: it.zoneId })));
      setDndPartialCredit(cfg.partialCredit);
    } else {
      setDndZones(createDefaultDndZones());
      setDndItems(createDefaultDndItems());
      setDndPartialCredit(false);
    }
    setPendingType(null);
  }, [question?.id]);

  // Whether the CURRENT type already has meaningful answer data worth
  // warning about before it's reset by a type switch.
  const hasAnswerData = () => {
    if (type === 'MCQ') return options.some((o) => o.text.trim() || o.isCorrect);
    if (type === 'SHORT_ANSWER') return !!expectedAnswer.trim() || !!shortAlsoAccept.trim();
    if (type === 'TRUE_FALSE') return true; // always encodes a concrete answer once saved
    if (type === 'FILL_BLANK') return !!fillTemplate.trim() || fillBlanks.some((b) => b.answer.trim());
    if (type === 'DRAG_DROP') return dndItems.some((it) => it.text.trim() || it.zoneId) || dndZones.some((z) => z.label.trim());
    return false;
  };

  const applyTypeChange = (newType: QuestionTypeValue) => {
    setType(newType);
    if (newType === 'MCQ') setOptions(DEFAULT_OPTIONS);
    if (newType === 'SHORT_ANSWER') {
      setExpectedAnswer('');
      setShortAlsoAccept('');
      setShortCaseSensitive(false);
    }
    if (newType === 'TRUE_FALSE') setTfCorrect(true);
    if (newType === 'FILL_BLANK') {
      setFillTemplate('');
      setFillBlanks([]);
      setFillCaseSensitive(false);
      setFillPartialCredit(false);
    }
    if (newType === 'DRAG_DROP') {
      setDndZones(createDefaultDndZones());
      setDndItems(createDefaultDndItems());
      setDndPartialCredit(false);
    }
  };

  const requestTypeChange = (newType: QuestionTypeValue) => {
    if (newType === type) return;
    if (question && hasAnswerData()) {
      setPendingType(newType);
    } else {
      applyTypeChange(newType);
    }
  };

  // Rows are derived from the sentence's [blank] count — adding or removing
  // a token adds or removes a row, keeping existing values by index.
  const updateFillTemplate = (next: string) => {
    setFillTemplate(next);
    const count = countBlankTokens(next);
    setFillBlanks((prev) => {
      const rows = [...prev];
      while (rows.length < count) rows.push({ answer: '', alsoAccept: '' });
      rows.length = count;
      return rows;
    });
  };

  const insertBlank = () => {
    const trimmedEnd = fillTemplate.replace(/\s+$/, '');
    updateFillTemplate(trimmedEnd ? `${trimmedEnd} [blank]` : '[blank]');
  };

  const updateBlankRow = (index: number, key: keyof FillBlankRow, value: string) => {
    setFillBlanks((prev) => prev.map((b, i) => (i === index ? { ...b, [key]: value } : b)));
  };

  const fillParts = useMemo(() => {
    const segments = fillTemplate.split('[blank]');
    const parts: { isBlank: boolean; text?: string; n?: number; answer?: string }[] = [];
    segments.forEach((segment, i) => {
      if (segment) parts.push({ isBlank: false, text: segment });
      if (i < segments.length - 1) parts.push({ isBlank: true, n: i + 1, answer: fillBlanks[i]?.answer ?? '' });
    });
    return parts;
  }, [fillTemplate, fillBlanks]);

  const addDndZone = () => {
    if (dndZones.length >= 4) return;
    setDndZones((prev) => [...prev, { id: makeShortId('z'), label: '' }]);
  };
  const renameDndZone = (index: number, label: string) => {
    setDndZones((prev) => prev.map((z, i) => (i === index ? { ...z, label } : z)));
  };
  const removeDndZone = (index: number) => {
    const zoneId = dndZones[index].id;
    setDndZones((prev) => prev.filter((_, i) => i !== index));
    setDndItems((prev) => prev.map((it) => (it.zoneId === zoneId ? { ...it, zoneId: null } : it)));
  };

  const addDndItem = () => {
    if (dndItems.length >= 12) return;
    setDndItems((prev) => [...prev, { id: makeShortId('i'), text: '', zoneId: null }]);
  };
  const updateDndItemText = (index: number, value: string) => {
    setDndItems((prev) => prev.map((it, i) => (i === index ? { ...it, text: value } : it)));
  };
  const setDndItemZone = (index: number, zoneId: string) => {
    setDndItems((prev) => prev.map((it, i) => (i === index ? { ...it, zoneId } : it)));
  };
  const removeDndItem = (index: number) => {
    setDndItems((prev) => prev.filter((_, i) => i !== index));
  };
  const handleDndItemDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    setDndItems((prev) => {
      const oldIndex = prev.findIndex((it) => it.id === active.id);
      const newIndex = prev.findIndex((it) => it.id === over.id);
      if (oldIndex === -1 || newIndex === -1) return prev;
      return arrayMove(prev, oldIndex, newIndex);
    });
  };

  // Drives both the disabled Save button and its inline error message.
  const dndError = type !== 'DRAG_DROP' ? null
    : dndZones.some((z) => !z.label.trim()) ? 'Every zone needs a name.'
    : dndItems.some((it) => !it.zoneId) ? 'Every item needs a zone — pick one below.'
    : null;

  const handleSave = () => {
    if (!text.trim()) { toast.error('Question text is required', { duration: 6000 }); return; }
    if (type === 'MCQ') {
      const filled = options.filter((o) => o.text.trim());
      if (filled.length < 2) { toast.error('Multiple choice questions need at least 2 options', { duration: 6000 }); return; }
      if (!filled.some((o) => o.isCorrect)) { toast.error('Mark at least one option as correct', { duration: 6000 }); return; }
    } else if (type === 'SHORT_ANSWER' && !expectedAnswer.trim()) {
      toast.error('Correct answer is required', { duration: 6000 });
      return;
    } else if (type === 'FILL_BLANK') {
      if (fillBlanks.length === 0) { toast.error('Add at least one [blank] to the sentence', { duration: 6000 }); return; }
      const emptyIndex = fillBlanks.findIndex((b) => !b.answer.trim());
      if (emptyIndex !== -1) { toast.error(`Blank ${emptyIndex + 1} needs an answer`, { duration: 6000 }); return; }
    } else if (type === 'DRAG_DROP') {
      if (dndZones.length < 2) { toast.error('Add at least 2 drop zones', { duration: 6000 }); return; }
      if (dndItems.length < 2) { toast.error('Add at least 2 items', { duration: 6000 }); return; }
      const emptyItemIndex = dndItems.findIndex((it) => !it.text.trim());
      if (emptyItemIndex !== -1) { toast.error(`Item ${emptyItemIndex + 1} needs text`, { duration: 6000 }); return; }
      if (dndError) { toast.error(dndError, { duration: 6000 }); return; }
    }

    const config: QuestionConfig | undefined =
      type === 'TRUE_FALSE'
        ? { correct: tfCorrect }
        : type === 'SHORT_ANSWER'
          ? {
              // Primary first, then alternatives; the backend de-duplicates.
              acceptedAnswers: [expectedAnswer.trim(), ...shortAlsoAccept.split(',').map((s) => s.trim()).filter(Boolean)],
              caseSensitive: shortCaseSensitive,
            }
        : type === 'FILL_BLANK'
          ? {
              template: fillTemplate.trim(),
              blanks: fillBlanks.map((b) => ({
                answers: [b.answer.trim(), ...b.alsoAccept.split(',').map((s) => s.trim()).filter(Boolean)],
              })),
              caseSensitive: fillCaseSensitive,
              partialCredit: fillPartialCredit,
            }
          : type === 'DRAG_DROP'
            ? {
                zones: dndZones.map((z) => ({ id: z.id, label: z.label.trim() })),
                items: dndItems.map((it) => ({ id: it.id, text: it.text.trim(), zoneId: it.zoneId as string })),
                partialCredit: dndPartialCredit,
              }
            : undefined;

    if (!question) {
      onCreate({
        text: text.trim(),
        type,
        options: type === 'MCQ' ? options.filter((o) => o.text.trim()).map((o) => ({ text: o.text.trim(), isCorrect: o.isCorrect })) : undefined,
        expectedAnswer: type === 'SHORT_ANSWER' ? expectedAnswer.trim() : undefined,
        config,
      });
    } else {
      onUpdate(
        question.id,
        text.trim(),
        type,
        options,
        question.options.map((o) => o.id),
        expectedAnswer.trim(),
        config,
      );
    }
  };

  const toggleCorrect = (index: number) => {
    setOptions((prev) => prev.map((o, i) => (i === index ? { ...o, isCorrect: !o.isCorrect } : o)));
  };

  return (
    <div className="flex-1 min-w-0 bg-white border border-border rounded-[20px] p-[22px]">
      <div className="flex items-center justify-between gap-2.5 flex-wrap">
        <div className="font-extrabold text-[17px]">{question ? `Question ${questionNumber}` : 'New question'}</div>
        <SegmentedTabs
          aria-label="Question type"
          options={TYPE_OPTIONS}
          value={type}
          onChange={requestTypeChange}
        />
      </div>

      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Enter your question…"
        rows={3}
        className="mt-3.5 w-full text-[15px] px-3.5 py-3 border-[1.5px] border-border-strong rounded-xl outline-none focus:border-accent resize-y min-h-[76px]"
      />

      {type === 'MCQ' && (
        <>
          <div className="text-[13px] font-bold mt-4">
            Answer options <span className="font-medium text-faint">— click the circle to mark the correct answer</span>
          </div>
          <div className="flex flex-col gap-2 mt-2">
            {options.map((opt, i) => (
              <div
                key={i}
                className={cn(
                  'box-border flex h-10 items-center gap-1.5 rounded-xl pl-1.5 pr-1 border-[1.5px]',
                  opt.isCorrect ? 'border-success bg-mint' : 'border-border-strong bg-white',
                )}
              >
                <button
                  type="button"
                  onClick={() => toggleCorrect(i)}
                  className="box-border inline-flex size-8 shrink-0 items-center justify-center rounded-[9px]"
                  aria-label={opt.isCorrect ? 'Correct answer' : 'Mark as correct answer'}
                >
                  <span
                    className={cn(
                      'grid size-[22px] place-items-center rounded-full border-2 text-white text-[11px] font-extrabold transition-colors',
                      opt.isCorrect ? 'border-success bg-success' : 'border-border-strong bg-white',
                    )}
                  >
                    {opt.isCorrect && <Check className="h-3 w-3" />}
                  </span>
                </button>
                <input
                  value={opt.text}
                  onChange={(e) => setOptions((prev) => prev.map((o, oi) => (oi === i ? { ...o, text: e.target.value } : o)))}
                  placeholder={`Option ${i + 1}`}
                  className="box-border h-8 flex-1 min-w-0 text-sm bg-transparent outline-none"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Remove option ${i + 1}`}
                  onClick={() => setOptions((prev) => prev.filter((_, oi) => oi !== i))}
                  className="shrink-0 text-faint hover:text-danger"
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            ))}
            <button
              type="button"
              onClick={() => setOptions((prev) => [...prev, { text: '', isCorrect: false }])}
              className="box-border flex h-10 items-center border-[1.5px] border-dashed border-border-strong rounded-xl px-3 text-[13px] font-bold text-accent hover:bg-off transition-colors text-left"
            >
              + Add option
            </button>
          </div>
        </>
      )}

      {type === 'SHORT_ANSWER' && (
        <>
          <div className="text-[13px] font-bold mt-4">
            Correct answer <span className="font-medium text-faint">— learners can answer with any of these</span>
          </div>
          <div className="grid gap-2 items-center mt-2" style={{ gridTemplateColumns: 'minmax(0,1fr) minmax(0,1.2fr)' }}>
            <input
              value={expectedAnswer}
              onChange={(e) => setExpectedAnswer(e.target.value)}
              placeholder="Answer"
              className={cn(
                'box-border h-10 text-sm px-3 border-[1.5px] rounded-[11px] outline-none focus:border-accent min-w-0',
                expectedAnswer.trim() ? 'border-border-strong' : 'border-danger',
              )}
            />
            <input
              value={shortAlsoAccept}
              onChange={(e) => setShortAlsoAccept(e.target.value)}
              placeholder="Also accept (comma separated)"
              className="box-border h-10 text-sm px-3 border-[1.5px] border-border-strong rounded-[11px] outline-none focus:border-accent min-w-0"
            />
          </div>

          <div className="flex items-center gap-3 mt-3.5 px-3.5 py-3 border border-border rounded-xl">
            <div className="flex-1">
              <div className="font-bold text-sm">Case-sensitive</div>
              <div className="text-xs text-subtle">
                {shortCaseSensitive ? '"Outcome" and "outcome" are marked differently.' : 'Capital letters are ignored when marking.'}
              </div>
            </div>
            <Toggle checked={shortCaseSensitive} onChange={setShortCaseSensitive} label="Case-sensitive" />
          </div>
        </>
      )}

      {type === 'TRUE_FALSE' && (
        <>
          <div className="text-[13px] font-bold mt-4">
            Correct answer <span className="font-medium text-faint">— click to mark</span>
          </div>
          <div className="grid grid-cols-2 gap-2.5 mt-2">
            {[true, false].map((v) => {
              const isSelected = tfCorrect === v;
              return (
                <button
                  key={String(v)}
                  type="button"
                  onClick={() => setTfCorrect(v)}
                  className={cn(
                    'box-border flex h-12 items-center justify-center gap-2.5 rounded-full px-[18px] border-2 text-[15px] font-extrabold text-ink transition-colors',
                    isSelected ? 'border-success bg-mint' : 'border-border-strong bg-white',
                  )}
                >
                  <span
                    className={cn(
                      'w-[22px] h-[22px] rounded-full border-2 grid place-items-center text-white text-[11px] font-extrabold',
                      isSelected ? 'border-success bg-success' : 'border-border-strong bg-white',
                    )}
                  >
                    {isSelected && <Check className="h-3 w-3" />}
                  </span>
                  {v ? 'True' : 'False'}
                </button>
              );
            })}
          </div>
          <div className="text-xs text-faint mt-2">Learners see True and False as two large buttons.</div>
        </>
      )}

      {type === 'FILL_BLANK' && (
        <>
          <div className="flex justify-between items-end gap-2.5 mt-4 flex-wrap">
            <div className="text-[13px] font-bold">
              Sentence <span className="font-medium text-faint">— type [blank] where each gap goes</span>
            </div>
            <Button type="button" variant="outline-light" size="sm" onClick={insertBlank} className="bg-white text-accent">
              + Insert [blank]
            </Button>
          </div>
          <textarea
            value={fillTemplate}
            onChange={(e) => updateFillTemplate(e.target.value)}
            rows={3}
            className="mt-2 w-full text-sm leading-relaxed px-3.5 py-3 border-[1.5px] border-border-strong rounded-xl outline-none focus:border-accent resize-y min-h-[80px] font-mono"
          />

          <div className="mt-3 bg-off border border-border rounded-2xl px-4 py-3.5">
            <div className="text-[11px] font-bold tracking-[.1em] text-faint">LIVE PREVIEW · WHAT LEARNERS SEE</div>
            <div className="mt-2 text-[15px] leading-[2.1] font-semibold text-ink">
              {fillParts.map((p, i) => (
                p.isBlank ? (
                  <span
                    key={i}
                    className="inline-flex items-center gap-1.5 align-middle mx-[3px] bg-white border-b-[2.5px] border-accent rounded-t-[7px] rounded-b-[2px] px-2.5 py-[3px] text-[13px] text-accent font-bold"
                  >
                    <span className="w-[17px] h-[17px] rounded-[5px] bg-accent text-white grid place-items-center text-[10px]">
                      {p.n}
                    </span>
                    {p.answer || 'answer?'}
                  </span>
                ) : (
                  <span key={i}>{p.text}</span>
                )
              ))}
            </div>
          </div>

          {fillBlanks.length === 0 && (
            <div className="mt-2.5 bg-warning-bg text-[#8A5A00] rounded-[10px] px-3 py-2.5 text-[13px] font-semibold">
              Add at least one [blank] to the sentence.
            </div>
          )}

          {fillBlanks.length > 0 && (
            <>
              <div className="text-[13px] font-bold mt-4">
                Correct answers <span className="font-medium text-faint">— {fillBlanks.length} blank{fillBlanks.length !== 1 ? 's' : ''}</span>
              </div>
              <div className="flex flex-col gap-2 mt-2">
                {fillBlanks.map((b, i) => (
                  <div key={i} className="grid gap-2 items-center" style={{ gridTemplateColumns: '30px minmax(0,1fr) minmax(0,1.2fr)' }}>
                    <span className="w-[26px] h-[26px] rounded-lg bg-accent text-white grid place-items-center text-xs font-extrabold">
                      {i + 1}
                    </span>
                    <input
                      value={b.answer}
                      onChange={(e) => updateBlankRow(i, 'answer', e.target.value)}
                      placeholder="Answer"
                      className={cn(
                        'box-border h-10 text-sm px-3 border-[1.5px] rounded-[11px] outline-none focus:border-accent min-w-0',
                        b.answer.trim() ? 'border-border-strong' : 'border-danger',
                      )}
                    />
                    <input
                      value={b.alsoAccept}
                      onChange={(e) => updateBlankRow(i, 'alsoAccept', e.target.value)}
                      placeholder="Also accept (comma separated)"
                      className="box-border h-10 text-sm px-3 border-[1.5px] border-border-strong rounded-[11px] outline-none focus:border-accent min-w-0"
                    />
                  </div>
                ))}
              </div>
            </>
          )}

          <div className="flex items-center gap-3 mt-3.5 px-3.5 py-3 border border-border rounded-xl">
            <div className="flex-1">
              <div className="font-bold text-sm">Case-sensitive</div>
              <div className="text-xs text-subtle">
                {fillCaseSensitive ? '"Outcome" and "outcome" are marked differently.' : 'Capital letters are ignored when marking.'}
              </div>
            </div>
            <Toggle checked={fillCaseSensitive} onChange={setFillCaseSensitive} label="Case-sensitive" />
          </div>
          <div className="flex items-center gap-3 mt-2 px-3.5 py-3 border border-border rounded-xl">
            <div className="flex-1">
              <div className="font-bold text-sm">Partial credit</div>
              <div className="text-xs text-subtle">
                {fillPartialCredit ? 'Each correct blank earns a share of the point.' : 'All blanks must be correct to earn the point.'}
              </div>
            </div>
            <Toggle checked={fillPartialCredit} onChange={setFillPartialCredit} label="Partial credit" />
          </div>
        </>
      )}

      {type === 'DRAG_DROP' && (
        <>
          <div className="flex justify-between items-center gap-2.5 mt-4 flex-wrap">
            <div className="text-[13px] font-bold">
              Drop zones <span className="font-medium text-faint">— up to 4 groups</span>
            </div>
            {dndZones.length < 4 && (
              <Button type="button" variant="outline-light" size="sm" onClick={addDndZone} className="bg-white text-accent">
                + Add zone
              </Button>
            )}
          </div>
          <div className="grid gap-2 mt-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))' }}>
            {dndZones.map((zone, i) => {
              const tint = ZONE_TINTS[i % ZONE_TINTS.length];
              const count = dndItems.filter((it) => it.zoneId === zone.id).length;
              return (
                <div key={zone.id} className={`${tint.bg} box-border rounded-xl pl-2.5 pr-1 h-10 flex items-center gap-2`}>
                  <span className="w-2.5 h-2.5 rounded-full flex-none" style={{ backgroundColor: tint.ink }} />
                  <input
                    value={zone.label}
                    onChange={(e) => renameDndZone(i, e.target.value)}
                    placeholder={`Group ${i + 1}`}
                    style={{ color: tint.ink }}
                    className="box-border h-8 flex-1 min-w-0 bg-transparent text-sm font-bold outline-none"
                  />
                  <span className="text-xs font-extrabold bg-white rounded-full px-2 py-0.5" style={{ color: tint.ink }}>
                    {count}
                  </span>
                  {dndZones.length > 2 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Remove zone ${i + 1}`}
                      onClick={() => removeDndZone(i)}
                      style={{ color: tint.ink }}
                      className="opacity-70 hover:opacity-100 transition-opacity shrink-0 hover:bg-white/50"
                    >
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              );
            })}
          </div>

          <div className="flex justify-between items-center gap-2.5 mt-4 flex-wrap">
            <div className="text-[13px] font-bold">
              Draggable items <span className="font-medium text-faint">— pick the correct zone for each</span>
            </div>
            {dndItems.length < 12 && (
              <Button type="button" variant="outline-light" size="sm" onClick={addDndItem} className="bg-white text-accent">
                + Add item
              </Button>
            )}
          </div>
          <DndContext sensors={dndSensors} collisionDetection={closestCenter} onDragEnd={handleDndItemDragEnd}>
            <SortableContext items={dndItems.map((it) => it.id)} strategy={verticalListSortingStrategy}>
              <div className="flex flex-col gap-2 mt-2">
                {dndItems.map((item, i) => (
                  <SortableDndItemRow
                    key={item.id}
                    item={item}
                    zones={dndZones}
                    onChangeText={(value) => updateDndItemText(i, value)}
                    onRemove={() => removeDndItem(i)}
                    onPickZone={(zoneId) => setDndItemZone(i, zoneId)}
                  />
                ))}
              </div>
            </SortableContext>
          </DndContext>

          <div className="text-xs text-faint mt-2.5">
            Items are shuffled for each learner. On phones, learners tap a card and then tap a zone.
          </div>

          <div className="flex items-center gap-3 mt-3.5 px-3.5 py-3 border border-border rounded-xl">
            <div className="flex-1">
              <div className="font-bold text-sm">Partial credit</div>
              <div className="text-xs text-subtle">
                {dndPartialCredit ? 'Each correctly placed card earns a share of the point.' : 'All cards must be in the right group to earn the point.'}
              </div>
            </div>
            <Toggle checked={dndPartialCredit} onChange={setDndPartialCredit} label="Partial credit" />
          </div>

          {dndError && (
            <div className="mt-2.5 bg-danger-bg text-danger rounded-[10px] px-3 py-2.5 text-[13px] font-semibold">
              {dndError}
            </div>
          )}
        </>
      )}

      <Button type="button" variant="primary" className="w-full mt-5" disabled={isSaving || !!dndError} onClick={handleSave}>
        {isSaving && <Loader2 className="h-4 w-4 animate-spin" />}
        {question ? 'Save changes' : 'Add question'}
      </Button>

      {question && (
        <div className="flex items-center justify-between mt-3 pt-4 border-t border-[#EEF2F8]">
          <button type="button" onClick={() => onDelete(question)} className="text-[13px] font-bold text-danger hover:underline">
            Delete question
          </button>
          <button
            type="button"
            onClick={() => onDuplicate(question)}
            disabled={isDuplicating}
            className="text-[13px] font-bold text-muted hover:text-ink transition-colors disabled:opacity-50"
          >
            {isDuplicating ? 'Duplicating…' : 'Duplicate'}
          </button>
        </div>
      )}

      <ConfirmModal
        open={pendingType !== null}
        onOpenChange={(open) => { if (!open) setPendingType(null); }}
        title="Change question type?"
        description="Switching type keeps the question text but resets its answer settings."
        confirmLabel="Change type"
        onConfirm={() => {
          if (pendingType) applyTypeChange(pendingType);
          setPendingType(null);
        }}
      />
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function AdminQuizBuilderPage() {
  const params = useParams();
  const router = useRouter();
  const courseId = String(params.courseId);
  const lessonId = String(params.lessonId);

  const [lesson, setLesson] = useState<LessonHeader | null>(null);
  const [quiz, setQuiz] = useState<QuizDetail | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fetchKey, setFetchKey] = useState(0);

  // Create-quiz form (no-quiz state)
  const [createTitle, setCreateTitle] = useState('');
  const [createPassMark, setCreatePassMark] = useState(70);
  const [createTimeLimit, setCreateTimeLimit] = useState('');
  const [isCreatingQuiz, setIsCreatingQuiz] = useState(false);

  // Quiz settings
  const [settingsTitle, setSettingsTitle] = useState('');
  const [settingsPassMark, setSettingsPassMark] = useState('');
  const [settingsTimeLimit, setSettingsTimeLimit] = useState('');
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [isTogglingHidden, setIsTogglingHidden] = useState(false);

  const [selectedQuestionId, setSelectedQuestionId] = useState<string | null>(null);
  const [isSavingQuestion, setIsSavingQuestion] = useState(false);
  const [movingQuestionId, setMovingQuestionId] = useState<string | null>(null);
  const [isDuplicating, setIsDuplicating] = useState(false);
  const [deleteQuestionTarget, setDeleteQuestionTarget] = useState<QuestionItem | null>(null);
  const [isDeletingQuestion, setIsDeletingQuestion] = useState(false);
  const [deleteQuizOpen, setDeleteQuizOpen] = useState(false);
  const [isDeletingQuiz, setIsDeletingQuiz] = useState(false);

  // ── Fetch ──────────────────────────────────────────────────────────────────
  useEffect(() => {
    let active = true;

    const load = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const fetchLesson = apiGet<{ lesson: LessonHeader }>(`/api/lessons/${lessonId}`);
        const fetchQuiz = apiGet<{ quiz: QuizDetail }>(`/api/quizzes/lesson/${lessonId}/admin`).catch(
          (err: { response?: { status?: number } }) => {
            if (err.response?.status === 404) return null;
            throw err;
          },
        );

        const [lessonRes, quizRes] = await Promise.all([fetchLesson, fetchQuiz]);
        if (!active) return;
        setLesson(lessonRes.data.lesson);
        const loadedQuiz = quizRes ? quizRes.data.quiz : null;
        setQuiz(loadedQuiz);

        if (loadedQuiz) {
          setSettingsTitle(loadedQuiz.title);
          setSettingsPassMark(String(loadedQuiz.passMark));
          setSettingsTimeLimit(loadedQuiz.timeLimitMinutes != null ? String(loadedQuiz.timeLimitMinutes) : '');
          setSelectedQuestionId((prev) => {
            if (prev && loadedQuiz.questions.some((q) => q.id === prev)) return prev;
            return loadedQuiz.questions[0]?.id ?? null;
          });
        }
      } catch {
        if (active) setError('Failed to load quiz builder. Please try again.');
      } finally {
        if (active) setIsLoading(false);
      }
    };

    load();
    return () => { active = false; };
  }, [lessonId, fetchKey]);

  const selectedQuestion = quiz?.questions.find((q) => q.id === selectedQuestionId) ?? null;
  const selectedIndex = selectedQuestion ? quiz!.questions.findIndex((q) => q.id === selectedQuestion.id) : -1;

  // ── Create quiz ───────────────────────────────────────────────────────────
  const handleCreateQuiz = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createTitle.trim()) return;
    setIsCreatingQuiz(true);
    try {
      await apiPost(`/api/quizzes/lesson/${lessonId}`, {
        title: createTitle.trim(),
        passMark: createPassMark,
        timeLimitMinutes: createTimeLimit ? Number(createTimeLimit) : null,
      });
      toast.success('Quiz created');
      setFetchKey((k) => k + 1);
    } catch (err: unknown) {
      toast.error(extractError(err, 'Failed to create quiz'), { duration: 6000 });
    } finally {
      setIsCreatingQuiz(false);
    }
  };

  // ── Quiz settings ─────────────────────────────────────────────────────────
  const handleSaveSettings = async () => {
    if (!quiz) return;
    if (!settingsTitle.trim()) { toast.error('Quiz title is required', { duration: 6000 }); return; }
    setIsSavingSettings(true);
    try {
      await apiPut(`/api/quizzes/${quiz.id}`, {
        title: settingsTitle.trim(),
        passMark: settingsPassMark.trim() ? Number(settingsPassMark) : 70,
        timeLimitMinutes: settingsTimeLimit.trim() ? Number(settingsTimeLimit) : null,
      });
      toast.success('Quiz saved');
      setFetchKey((k) => k + 1);
    } catch (err: unknown) {
      toast.error(extractError(err, 'Failed to save quiz'), { duration: 6000 });
    } finally {
      setIsSavingSettings(false);
    }
  };

  // Saves immediately (like the other quiz settings endpoints) and updates the
  // local quiz in place so an in-progress question edit isn't thrown away.
  const handleToggleHidden = async (next: boolean) => {
    if (!quiz) return;
    setIsTogglingHidden(true);
    try {
      await apiPut(`/api/quizzes/${quiz.id}`, { isHidden: next });
      setQuiz((q) => (q ? { ...q, isHidden: next } : q));
      toast.success(next ? 'Quiz hidden from learners' : 'Quiz visible to learners');
    } catch (err: unknown) {
      toast.error(extractError(err, 'Failed to update quiz visibility'), { duration: 6000 });
    } finally {
      setIsTogglingHidden(false);
    }
  };

  const handleDeleteQuiz = async () => {
    if (!quiz) return;
    setIsDeletingQuiz(true);
    try {
      await apiDelete(`/api/quizzes/${quiz.id}`);
      toast.success('Quiz deleted');
      router.push(`/admin/courses/${courseId}/builder`);
    } catch (err: unknown) {
      toast.error(extractError(err, 'Failed to delete quiz'), { duration: 6000 });
      setIsDeletingQuiz(false);
      setDeleteQuizOpen(false);
    }
  };

  // ── Move question ─────────────────────────────────────────────────────────
  const handleMoveQuestion = async (questionId: string, direction: 'up' | 'down') => {
    setMovingQuestionId(questionId);
    try {
      await apiPatch(`/api/quizzes/questions/${questionId}/move`, { direction });
      setFetchKey((k) => k + 1);
    } catch (err: unknown) {
      toast.error(extractError(err, 'Failed to move question'), { duration: 6000 });
    } finally {
      setMovingQuestionId(null);
    }
  };

  // ── Create / update question ──────────────────────────────────────────────
  const handleCreateQuestion = async (payload: {
    text: string;
    type: QuestionTypeValue;
    options?: { text: string; isCorrect: boolean }[];
    expectedAnswer?: string;
    config?: QuestionConfig;
  }) => {
    if (!quiz) return;
    setIsSavingQuestion(true);
    try {
      const res = await apiPost<{ question: QuestionItem }>(`/api/quizzes/${quiz.id}/questions`, payload);
      toast.success('Question added');
      setSelectedQuestionId(res.data.question.id);
      setFetchKey((k) => k + 1);
    } catch (err: unknown) {
      toast.error(extractError(err, 'Failed to add question'), { duration: 6000 });
    } finally {
      setIsSavingQuestion(false);
    }
  };

  const handleUpdateQuestion = async (
    questionId: string,
    text: string,
    type: QuestionTypeValue,
    options: EditorOption[],
    originalOptionIds: string[],
    expectedAnswer: string,
    config?: QuestionConfig,
  ) => {
    setIsSavingQuestion(true);
    try {
      if (type === 'SHORT_ANSWER') {
        await apiPut(`/api/quizzes/questions/${questionId}`, { text, type, expectedAnswer, config });
      } else if (type === 'TRUE_FALSE' || type === 'FILL_BLANK' || type === 'DRAG_DROP') {
        await apiPut(`/api/quizzes/questions/${questionId}`, { text, type, config });
      } else {
        await apiPut(`/api/quizzes/questions/${questionId}`, { text, type });
        const removedIds = originalOptionIds.filter((id) => !options.some((o) => o.id === id));
        await Promise.all(removedIds.map((id) => apiDelete(`/api/quizzes/options/${id}`)));
        await Promise.all(
          options.map((o) => (o.id
            ? apiPut(`/api/quizzes/options/${o.id}`, { text: o.text.trim(), isCorrect: o.isCorrect })
            : apiPost(`/api/quizzes/questions/${questionId}/options`, { text: o.text.trim(), isCorrect: o.isCorrect }))),
        );
      }
      toast.success('Question updated');
      setFetchKey((k) => k + 1);
    } catch (err: unknown) {
      toast.error(extractError(err, 'Failed to update question'), { duration: 6000 });
    } finally {
      setIsSavingQuestion(false);
    }
  };

  const handleDeleteQuestion = async () => {
    if (!deleteQuestionTarget) return;
    setIsDeletingQuestion(true);
    try {
      await apiDelete(`/api/quizzes/questions/${deleteQuestionTarget.id}`);
      toast.success('Question deleted');
      setDeleteQuestionTarget(null);
      if (selectedQuestionId === deleteQuestionTarget.id) setSelectedQuestionId(null);
      setFetchKey((k) => k + 1);
    } catch (err: unknown) {
      toast.error(extractError(err, 'Failed to delete question'), { duration: 6000 });
    } finally {
      setIsDeletingQuestion(false);
    }
  };

  const handleDuplicateQuestion = async (question: QuestionItem) => {
    if (!quiz) return;
    setIsDuplicating(true);
    try {
      const payload: Record<string, unknown> = { text: question.text, type: question.type };
      if (question.type === 'MCQ') {
        payload.options = question.options.map((o) => ({ text: o.text, isCorrect: o.isCorrect }));
      } else if (question.type === 'TRUE_FALSE' || question.type === 'FILL_BLANK' || question.type === 'DRAG_DROP') {
        payload.config = question.config;
      } else {
        payload.expectedAnswer = question.expectedAnswer;
        if (question.type === 'SHORT_ANSWER' && question.config) payload.config = question.config;
      }
      const res = await apiPost<{ question: QuestionItem }>(`/api/quizzes/${quiz.id}/questions`, payload);
      toast.success('Question duplicated');
      setSelectedQuestionId(res.data.question.id);
      setFetchKey((k) => k + 1);
    } catch (err: unknown) {
      toast.error(extractError(err, 'Failed to duplicate question'), { duration: 6000 });
    } finally {
      setIsDuplicating(false);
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
      {/* ── Header ── */}
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <Link
            href={`/admin/courses/${courseId}/builder`}
            className="inline-flex items-center gap-1 text-[13px] font-bold text-subtle hover:text-ink transition-colors"
          >
            <ChevronLeft className="h-3.5 w-3.5" /> Back to curriculum
          </Link>
          <h1 className="text-[30px] font-extrabold tracking-[-0.03em] text-ink mt-1.5">
            {quiz ? quiz.title : lesson?.title ?? 'Quiz'}
          </h1>
          {lesson && quiz && <p className="text-sm text-subtle mt-1">Quiz for {lesson.title}</p>}
        </div>
        {quiz && (
          <Button type="button" variant="primary" disabled={isSavingSettings} onClick={handleSaveSettings}>
            {isSavingSettings && <Loader2 className="h-4 w-4 animate-spin" />}
            Save quiz
          </Button>
        )}
      </div>

      {/* ── Visibility ── */}
      {quiz && (
        <div className="mt-4">
          {quiz.isHidden && (
            <div className="bg-warning-bg text-[#8A5A00] rounded-xl px-3.5 py-2.5 text-[13px] font-semibold mb-2.5">
              This quiz is hidden — learners cannot see it
            </div>
          )}
          <div className="flex items-center gap-3 px-3.5 py-3 border border-border rounded-xl bg-white">
            <div className="flex-1">
              <div className="font-bold text-sm">Hide from learners</div>
              <div className="text-xs text-subtle">
                {quiz.isHidden ? 'The quiz is kept and editable here, but learners never see it.' : 'Learners see this quiz in the lesson player.'}
              </div>
            </div>
            <Toggle checked={quiz.isHidden} onChange={handleToggleHidden} disabled={isTogglingHidden} label="Hide from learners" />
          </div>
        </div>
      )}

      {/* ── No quiz yet ── */}
      {!quiz && (
        <div className="bg-white border border-border rounded-[20px] p-8 mt-4 text-center">
          <FileQuestion className="h-9 w-9 text-border-strong mx-auto" />
          <p className="font-extrabold text-[17px] mt-3">No quiz yet</p>
          <p className="text-sm text-muted mt-1">Create a quiz for this lesson to test learner understanding.</p>
          <form onSubmit={handleCreateQuiz} className="mt-6 max-w-sm mx-auto text-left flex flex-col gap-3.5">
            <label className="flex flex-col gap-1.5 text-[13px] font-bold text-ink">
              Title
              <input
                value={createTitle}
                onChange={(e) => setCreateTitle(e.target.value)}
                placeholder="e.g. Module 1 quiz"
                className="box-border h-10 text-sm px-3 border-[1.5px] border-border-strong rounded-[11px] outline-none focus:border-accent"
              />
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <label className="flex flex-col gap-1.5 text-[13px] font-bold text-ink">
                Pass mark
                <div className="box-border flex h-10 border-[1.5px] border-border-strong rounded-[11px] overflow-hidden focus-within:border-accent">
                  <input
                    type="number" min={0} max={100}
                    value={createPassMark}
                    onChange={(e) => setCreatePassMark(isNaN(e.target.valueAsNumber) ? 70 : e.target.valueAsNumber)}
                    className="h-full w-full min-w-0 text-sm px-3 outline-none"
                  />
                  <span className="flex items-center bg-header px-2.5 text-xs text-subtle">%</span>
                </div>
              </label>
              <label className="flex flex-col gap-1.5 text-[13px] font-bold text-ink">
                Time limit
                <div className="box-border flex h-10 border-[1.5px] border-border-strong rounded-[11px] overflow-hidden focus-within:border-accent">
                  <input
                    type="number" min={1}
                    value={createTimeLimit}
                    onChange={(e) => setCreateTimeLimit(e.target.value)}
                    placeholder="No limit"
                    className="h-full w-full min-w-0 text-sm px-3 outline-none"
                  />
                  <span className="flex items-center bg-header px-2.5 text-xs text-subtle">min</span>
                </div>
              </label>
            </div>
            <Button type="submit" variant="primary" disabled={isCreatingQuiz || !createTitle.trim()} className="mt-1">
              {isCreatingQuiz && <Loader2 className="h-4 w-4 animate-spin" />}
              Create quiz
            </Button>
          </form>
        </div>
      )}

      {/* ── Quiz exists ── */}
      {quiz && (
        <>
          <div className="mt-4 bg-white border border-border rounded-[20px] p-[18px_20px]">
            <div className="flex justify-end -mt-1 -mb-1">
              <button
                type="button"
                onClick={() => setDeleteQuizOpen(true)}
                className="text-[13px] font-bold text-danger hover:underline"
              >
                Delete quiz
              </button>
            </div>
            <div className="grid gap-3.5" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))' }}>
            <label className="flex flex-col gap-1.5 text-[13px] font-bold text-ink">
              Quiz title
              <input
                value={settingsTitle}
                onChange={(e) => setSettingsTitle(e.target.value)}
                className="box-border h-10 text-sm px-3 border-[1.5px] border-border-strong rounded-[11px] outline-none focus:border-accent"
              />
            </label>
            <label className="flex flex-col gap-1.5 text-[13px] font-bold text-ink">
              Pass mark
              <div className="box-border flex h-10 border-[1.5px] border-border-strong rounded-[11px] overflow-hidden focus-within:border-accent">
                <input
                  type="number" min={0} max={100}
                  value={settingsPassMark}
                  onChange={(e) => setSettingsPassMark(e.target.value)}
                  className="h-full w-full min-w-0 text-sm px-3 outline-none"
                />
                <span className="flex items-center bg-header px-2.5 text-xs text-subtle">%</span>
              </div>
            </label>
            <label className="flex flex-col gap-1.5 text-[13px] font-bold text-ink">
              Time limit
              <div className="box-border flex h-10 border-[1.5px] border-border-strong rounded-[11px] overflow-hidden focus-within:border-accent">
                <input
                  type="number" min={1}
                  value={settingsTimeLimit}
                  onChange={(e) => setSettingsTimeLimit(e.target.value)}
                  placeholder="No limit"
                  className="h-full w-full min-w-0 text-sm px-3 outline-none"
                />
                <span className="flex items-center bg-header px-2.5 text-xs text-subtle">min</span>
              </div>
            </label>
            </div>
          </div>

          <div className="flex gap-[18px] mt-3.5 flex-wrap items-start">
            <div className="flex-[0_1_340px] min-w-[260px] bg-white border border-border rounded-[20px] overflow-hidden">
              <div className="px-4 py-3.5 font-extrabold text-[15px] border-b border-[#EEF2F8]">
                Questions ({quiz.questions.length})
              </div>
              {quiz.questions.map((q, idx) => (
                <QuestionListItem
                  key={q.id}
                  question={q}
                  index={idx}
                  selected={selectedQuestionId === q.id}
                  isFirst={idx === 0}
                  isLast={idx === quiz.questions.length - 1}
                  isMoving={movingQuestionId === q.id}
                  onSelect={() => setSelectedQuestionId(q.id)}
                  onMove={(direction) => handleMoveQuestion(q.id, direction)}
                />
              ))}
              <button
                type="button"
                onClick={() => setSelectedQuestionId(null)}
                className="box-border flex h-10 w-full items-center px-4 text-left text-[13px] font-bold text-accent hover:bg-off transition-colors"
              >
                + Add question
              </button>
            </div>

            <QuestionEditorPanel
              question={selectedQuestion}
              questionNumber={selectedIndex >= 0 ? selectedIndex + 1 : null}
              isSaving={isSavingQuestion}
              onCreate={handleCreateQuestion}
              onUpdate={handleUpdateQuestion}
              onDelete={setDeleteQuestionTarget}
              onDuplicate={handleDuplicateQuestion}
              isDuplicating={isDuplicating}
            />
          </div>
        </>
      )}

      <ConfirmModal
        open={deleteQuizOpen}
        onOpenChange={setDeleteQuizOpen}
        title="Delete quiz"
        description="This will permanently delete the quiz and all its questions. This cannot be undone."
        confirmLabel="Delete quiz"
        onConfirm={handleDeleteQuiz}
        isLoading={isDeletingQuiz}
        variant="danger"
      />

      <ConfirmModal
        open={!!deleteQuestionTarget}
        onOpenChange={(open) => { if (!open) setDeleteQuestionTarget(null); }}
        title="Delete question"
        description="This question and its options will be permanently deleted."
        confirmLabel="Delete"
        onConfirm={handleDeleteQuestion}
        isLoading={isDeletingQuestion}
        variant="danger"
      />
    </div>
  );
}
