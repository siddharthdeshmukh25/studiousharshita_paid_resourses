'use client';

import { DayStats } from './VisitCalendar';

const LEVELS = [
  'bg-slate-100 dark:bg-white/[0.04]',
  'bg-blue-200 dark:bg-blue-500/25',
  'bg-blue-400 dark:bg-blue-500/45',
  'bg-blue-500 dark:bg-blue-500/70',
  'bg-blue-600 dark:bg-blue-500',
];

const levelFor = (value: number, max: number) => {
  if (!value) return 0;
  const ratio = max > 0 ? value / max : 0;
  if (ratio > 0.75) return 4;
  if (ratio > 0.5) return 3;
  if (ratio > 0.25) return 2;
  return 1;
};

/**
 * Year-at-a-glance contribution grid: one square per day, columns are weeks,
 * rows are weekdays. Clicking a square selects that day in the calendar.
 */
export default function ActivitySquares({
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
  if (!today) return null;

  const max = Math.max(1, ...Object.values(days).map((stats) => stats.visitors));
  const end = new Date(`${today}T00:00:00`);
  const start = new Date(end);
  start.setDate(start.getDate() - 364);
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7)); // align to Monday

  const weeks: string[][] = [];
  const cursor = new Date(start);
  while (cursor <= end) {
    const week: string[] = [];
    for (let index = 0; index < 7; index += 1) {
      const value = cursor.toISOString().slice(0, 10);
      week.push(value);
      cursor.setDate(cursor.getDate() + 1);
    }
    weeks.push(week);
  }

  return (
    <div>
      <div className="flex gap-[3px] overflow-x-auto pb-1">
        {weeks.map((week) => (
          <div key={week[0]} className="flex flex-col gap-[3px]">
            {week.map((day) => {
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
                  className={`h-[11px] w-[11px] shrink-0 rounded-[2px] transition ${
                    isFuture ? 'bg-transparent' : LEVELS[levelFor(stats?.visitors || 0, max)]
                  } ${isSelected ? 'ring-1 ring-gray-900 dark:ring-white' : ''}`}
                />
              );
            })}
          </div>
        ))}
      </div>
      <div className="mt-2 flex items-center justify-end gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
        Less
        {LEVELS.map((level) => <i key={level} className={`h-2.5 w-2.5 rounded-[2px] ${level}`} />)}
        More
      </div>
    </div>
  );
}
