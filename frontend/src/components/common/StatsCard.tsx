import { type LucideIcon } from 'lucide-react';

interface StatsCardProps {
  label: string;
  value: number | string;
  icon: LucideIcon;
  color: 'blue' | 'green' | 'purple' | 'amber';
  isLoading?: boolean;
  bgClassName?: string;
}

const colorMap: Record<string, string> = {
  blue:   'text-blue-600',
  green:  'text-green-600',
  purple: 'text-purple-600',
  amber:  'text-amber-600',
};

export default function StatsCard({ label, value, icon: Icon, color, isLoading, bgClassName }: StatsCardProps) {
  const textColor = colorMap[color];
  const bg = bgClassName ?? 'bg-white';

  if (isLoading) {
    return (
      <div className={`${bg} rounded-xl p-6 border border-[#E2E8F0] shadow-md`}>
        <div className="animate-pulse">
          <div className="flex items-center justify-between mb-4">
            <div className="h-3 w-24 bg-slate-200 rounded" />
            <div className="h-4 w-4 bg-slate-200 rounded" />
          </div>
          <div className="h-9 w-16 bg-slate-200 rounded" />
        </div>
      </div>
    );
  }

  return (
    <div className={`${bg} rounded-xl p-6 border border-[#E2E8F0] shadow-md`}>
      <div className="flex items-center justify-between mb-4">
        <span className="text-xs font-semibold uppercase tracking-wide text-[#94A3B8]">{label}</span>
        <Icon className={`h-4 w-4 shrink-0 ${textColor}`} />
      </div>
      <div className={`text-3xl font-bold ${textColor}`}>{value}</div>
    </div>
  );
}
