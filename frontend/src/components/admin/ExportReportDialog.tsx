'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { downloadFile } from '@/lib/download';
import { PRESET_LABELS, fromIsoDate, toIsoDate, valueForPreset, type DateRangePreset } from '@/lib/dateRange';
import { useOpenSession } from '@/hooks/useOpenSession';
import ConfirmDialog from '@/components/common/ConfirmDialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

type Section = 'summary' | 'monthly' | 'by-course';

const SECTIONS: { value: Section; label: string; description: string; file: string }[] = [
  { value: 'summary', label: 'Summary', description: 'Payments, gross, refunds and net for the period', file: 'summary' },
  { value: 'monthly', label: 'Monthly revenue', description: 'Gross, refunds and net for each month', file: 'monthly-revenue' },
  { value: 'by-course', label: 'Revenue by course', description: 'Payments and net revenue for each course', file: 'revenue-by-course' },
];

const PERIODS: DateRangePreset[] = ['month', '30d', 'year', 'custom'];

// Mirrors the file names the server sends, so the footer shows what will be saved.
const reportFileName = (sections: Section[], from: string, to: string): string => {
  const range = `${from}_to_${to}`;
  if (sections.length === 1) return `${SECTIONS.find((s) => s.value === sections[0])!.file}-${range}.csv`;
  return `finance-report-${range}.zip`;
};

export default function ExportReportDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  // Keyed per opening so every opening starts from the defaults.
  const session = useOpenSession(open);
  return <ExportForm key={session} open={open} onOpenChange={onOpenChange} />;
}

const dateField =
  'box-border h-10 w-full rounded-control border-[1.5px] border-border-strong bg-white px-3 text-sm font-semibold text-ink outline-none focus:border-accent focus-visible:ring-3 focus-visible:ring-accent/20';

function ExportForm({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const today = toIsoDate(new Date());
  const [period, setPeriod] = useState<DateRangePreset>('month');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState(today);
  const [sections, setSections] = useState<Section[]>(['summary', 'monthly', 'by-course']);
  const [busy, setBusy] = useState(false);

  const preset = period === 'custom' ? null : valueForPreset(period);
  const range = preset ? { from: preset.from, to: preset.to } : { from: customFrom, to: customTo };
  const rangeValid =
    !!fromIsoDate(range.from) && !!fromIsoDate(range.to) && range.from <= range.to && range.to <= today;
  const ordered = SECTIONS.map((s) => s.value).filter((v) => sections.includes(v));
  const canDownload = rangeValid && ordered.length > 0;

  const toggle = (value: Section) =>
    setSections((prev) => (prev.includes(value) ? prev.filter((s) => s !== value) : [...prev, value]));

  const download = async () => {
    if (!canDownload) return;
    setBusy(true);
    try {
      const params = new URLSearchParams({ from: range.from, to: range.to, sections: ordered.join(',') });
      await downloadFile(`/api/finance/export?${params}`, reportFileName(ordered, range.from, range.to));
      onOpenChange(false);
    } catch {
      toast.error('Could not download the report. Please try again.', { duration: 6000 });
    } finally {
      setBusy(false);
    }
  };

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Export report"
      description="Download the finance figures for a period. Totals match the overview."
      confirmLabel="Download"
      onConfirm={download}
      isLoading={busy}
      confirmDisabled={!canDownload}
      footerNote={canDownload ? reportFileName(ordered, range.from, range.to) : 'Choose a period and at least one section'}
    >
      <div className="grid gap-1.5">
        <span id="export-period-label" className="text-sm font-semibold text-ink">Period</span>
        <Select
          value={period}
          onValueChange={(v) => v && setPeriod(v as DateRangePreset)}
          items={PERIODS.map((p) => ({ value: p, label: PRESET_LABELS[p] }))}
        >
          <SelectTrigger className="w-full bg-white" aria-labelledby="export-period-label">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {PERIODS.map((p) => (
              <SelectItem key={p} value={p}>{PRESET_LABELS[p]}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        {period === 'custom' && (
          <div className="mt-1 grid grid-cols-2 gap-2.5">
            <label className="grid gap-1 text-xs font-bold text-muted">
              From
              <input type="date" value={customFrom} max={customTo || today} onChange={(e) => setCustomFrom(e.target.value)} className={dateField} />
            </label>
            <label className="grid gap-1 text-xs font-bold text-muted">
              To
              <input type="date" value={customTo} min={customFrom || undefined} max={today} onChange={(e) => setCustomTo(e.target.value)} className={dateField} />
            </label>
          </div>
        )}
      </div>

      <fieldset className="grid gap-1.5">
        <legend className="mb-1.5 text-sm font-semibold text-ink">Sections</legend>
        {SECTIONS.map((s) => (
          <label
            key={s.value}
            className="flex cursor-pointer items-start gap-3 rounded-[12px] border border-border-strong bg-white px-3 py-2.5 has-[:checked]:border-accent has-[:checked]:bg-tint"
          >
            <input
              type="checkbox"
              checked={sections.includes(s.value)}
              onChange={() => toggle(s.value)}
              className="mt-0.5 size-4 accent-[var(--color-accent)]"
            />
            <span>
              <span className="block text-sm font-bold text-ink">{s.label}</span>
              <span className="block text-xs text-subtle">{s.description}</span>
            </span>
          </label>
        ))}
      </fieldset>

      <div className="flex items-center justify-between rounded-[12px] bg-off px-3 py-2.5 text-sm">
        <span className="font-semibold text-muted">Format</span>
        <span className="font-bold text-ink">CSV</span>
      </div>
    </ConfirmDialog>
  );
}
