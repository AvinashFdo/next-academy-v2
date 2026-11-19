'use client';

import { useState } from 'react';
import { CalendarDays, ChevronDown } from 'lucide-react';
import { startOfDay } from 'date-fns';
import { DayPicker } from 'react-day-picker';
import { enGB } from 'react-day-picker/locale';
import 'react-day-picker/style.css';
import { cn } from '@/lib/utils';
import { formatDay, fromIsoDate, toIsoDate } from '@/lib/dateRange';
import { buttonVariants } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { RDP_VARS } from './DateRangePicker';

interface DatePickerProps {
  /** An ISO date (yyyy-MM-dd), or an empty string for none. */
  value: string;
  onChange: (value: string) => void;
  /** Earliest and latest allowed day, as ISO dates. */
  min?: string;
  max?: string;
  /** Put the id on the trigger so a `<label htmlFor>` names it. */
  id?: string;
  'aria-label'?: string;
  'aria-invalid'?: boolean;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}

// One date. The same calendar as DateRangePicker (Monday start, accent selection, today
// ringed) behind a 40px trigger that lines up with Input and Select. A day click picks the
// date and closes the calendar. Keep the value as an ISO string so it posts as it is.
export default function DatePicker({
  value, onChange, min, max, id, placeholder = 'Select a date', disabled, className, ...aria
}: DatePickerProps) {
  const [open, setOpen] = useState(false);
  const selected = fromIsoDate(value);
  const minDay = fromIsoDate(min);
  const maxDay = fromIsoDate(max);
  const label = selected ? formatDay(selected) : placeholder;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        id={id}
        disabled={disabled}
        aria-label={aria['aria-label']}
        aria-invalid={aria['aria-invalid']}
        className={cn(
          buttonVariants({ variant: 'outline-light', size: 'md' }),
          'w-full justify-start bg-white font-semibold',
          selected ? 'text-ink' : 'font-normal text-faint',
          open && 'border-accent',
          aria['aria-invalid'] && 'border-danger',
          className,
        )}
      >
        <CalendarDays className="shrink-0 text-muted" aria-hidden="true" />
        <span className="min-w-0 truncate">{label}</span>
        <ChevronDown className="ml-auto shrink-0 text-faint" aria-hidden="true" />
      </PopoverTrigger>

      <PopoverContent align="start" className="w-auto p-3">
        <DayPicker
          mode="single"
          weekStartsOn={1}
          locale={enGB}
          selected={selected}
          defaultMonth={selected ?? maxDay ?? startOfDay(new Date())}
          endMonth={maxDay}
          startMonth={minDay}
          disabled={[...(minDay ? [{ before: minDay }] : []), ...(maxDay ? [{ after: maxDay }] : [])]}
          onSelect={(day) => {
            if (!day) return;
            onChange(toIsoDate(day));
            setOpen(false);
          }}
          style={RDP_VARS}
        />
      </PopoverContent>
    </Popover>
  );
}
