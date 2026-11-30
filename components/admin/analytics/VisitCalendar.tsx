'use client';

import { useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';

export type DayStats = { views: number; visitors: number; actions: number };

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const monthLabel = (month: string) => {
  const date = new Date(`${month}-01T00:00:00`);
  if (!month || Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric' }).format(date);
};

const shiftMonth = (month: string, delta: number) => {
  const date = new Date(`${month}-01T00:00:00`);
  date.setMonth(date.getMonth() + delta);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
};

const intensity = (value: number, max: number) => {
  if (!value) return 'bg-slate-100 text-slate-400 dark:bg-white/5 dark:text-slate-500';
  const ratio = max > 0 ? value / max : 0;
  if (ratio > 0.75) return 'bg-blue-600 text-white';
  if (ratio > 0.5) return 'bg-blue-500/80 text-white';
  if (ratio > 0.25) return 'bg-blue-400/70 text-white';
  return 'bg-blue-300/60 text-blue-950 dark:bg-blue-500/30 dark:text-blue-100';
};

export default function VisitCalendar({
  days,
  today,
  selected,
  onSelect,
}: {
  days: Record<string, DayStats>;
  today: string;
  selected: string | null;
  onSelect: (day: string | null) => void;
}) {
  const [month, setMonth] = useState(() => {
    const base = selected || today;
    if (base) return base.slice(0, 7);
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  });

  const [year, monthNumber] = month.split('-').map(Number);
  const firstWeekday = (new Date(year, monthNumber - 1, 1).getDay() + 6) % 7; // Monday-first
  const daysInMonth = new Date(year, monthNumber, 0).getDate();

  const max = Math.max(1, ...Object.entries(days)
    .filter(([day]) => day.startsWith(month))
    .map(([, stats]) => stats.visitors));

  const monthTotal = Object.entries(days)
    .filter(([day]) => day.startsWith(month))
    .reduce((sum, [, stats]) => sum + stats.visitors, 0);

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <CalendarDays className="h-4 w-4 text-[#60A5FA]" />
          <p className="text-sm font-semibold text-gray-900 dark:text-gray-100">{monthLabel(month)}</p>
          <span className="rounded-full bg-[#60A5FA]/10 px-2 py-0.5 text-[11px] font-medium text-[#3B82F6] dark:text-[#93C5FD]">
            {monthTotal} visitors
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setMonth(shiftMonth(month, -1))}
            className="rounded-md border border-slate-200 p-1.5 text-slate-500 transition hover:bg-slate-100 dark:border-gray-700 dark:text-slate-300 dark:hover:bg-white/5"
            aria-label="Previous month"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setMonth(shiftMonth(month, 1))}
            className="rounded-md border border-slate-200 p-1.5 text-slate-500 transition hover:bg-slate-100 dark:border-gray-700 dark:text-slate-300 dark:hover:bg-white/5"
            aria-label="Next month"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-7 gap-1 text-center text-[10px] font-medium uppercase tracking-wide text-slate-400">
        {WEEKDAYS.map((weekday) => <span key={weekday}>{weekday}</span>)}
      </div>

      <div className="mt-1 grid grid-cols-7 gap-1">
        {Array.from({ length: firstWeekday }).map((_, index) => (
          <span key={`blank-${index}`} />
        ))}
        {Array.from({ length: daysInMonth }, (_, index) => {
          const day = `${month}-${String(index + 1).padStart(2, '0')}`;
          const stats = days[day];
          const isFuture = day > today;
          const isSelected = selected === day;
          return (
            <button
              key={day}
              type="button"
              disabled={isFuture}
              onClick={() => onSelect(isSelected ? null : day)}
              title={`${day} · ${stats?.visitors || 0} visitors · ${stats?.views || 0} views`}
              className={`relative flex h-11 flex-col items-center justify-center rounded-md text-xs transition ${
                isFuture ? 'cursor-default opacity-40 bg-slate-50 dark:bg-white/[0.02]' : intensity(stats?.visitors || 0, max)
              } ${isSelected ? 'ring-2 ring-[#60A5FA] ring-offset-1 ring-offset-white dark:ring-offset-gray-900' : ''} ${
                isFuture ? 'text-slate-400' : ''
              }`}
            >
              <span className="font-semibold leading-none">{index + 1}</span>
              <span className="mt-0.5 text-[9px] leading-none opacity-80">{stats?.visitors || ''}</span>
              {day === today && (
                <i className="absolute bottom-1 h-1 w-1 rounded-full bg-current opacity-70" />
              )}
            </button>
          );
        })}
      </div>

      <div className="mt-3 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
        <span className="flex items-center gap-1.5">
          Less
          <i className="h-2.5 w-2.5 rounded-sm bg-slate-100 dark:bg-white/10" />
          <i className="h-2.5 w-2.5 rounded-sm bg-blue-300/60" />
          <i className="h-2.5 w-2.5 rounded-sm bg-blue-500/80" />
          <i className="h-2.5 w-2.5 rounded-sm bg-blue-600" />
          More
        </span>
        {selected && (
          <button type="button" onClick={() => onSelect(null)} className="font-medium text-[#3B82F6] hover:underline dark:text-[#93C5FD]">
            Clear day
          </button>
        )}
      </div>
    </div>
  );
}
