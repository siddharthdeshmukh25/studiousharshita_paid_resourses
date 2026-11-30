'use client';

import { countryFlag, countryName } from '@/lib/countries';
import type { CountryVisitors } from './WorldVisitorMap';

export default function CountryList({
  countries,
  limit = 10,
  showRegistered = false,
}: {
  countries: CountryVisitors[];
  limit?: number;
  showRegistered?: boolean;
}) {
  const rows = countries.slice(0, limit);
  const weight = (row: CountryVisitors) => row.visitors + (row.registered || 0);
  const max = Math.max(1, ...rows.map(weight));
  const total = countries.reduce((sum, row) => sum + row.visitors, 0);

  if (!rows.length) {
    return <p className="text-sm text-slate-500 dark:text-slate-400">No country data for this period yet.</p>;
  }

  return (
    <ul className="space-y-2.5">
      {rows.map((row, index) => {
        const share = total > 0 ? Math.round((row.visitors / total) * 100) : 0;
        return (
          <li key={`${row.country}-${index}`}>
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="flex min-w-0 items-center gap-2">
                <span className="w-4 text-right text-[11px] font-medium text-slate-400">{index + 1}</span>
                <span className="text-sm leading-none">{countryFlag(row.country) || '🌍'}</span>
                <span className="truncate text-slate-700 dark:text-slate-200">
                  {row.country === 'XX' ? 'Unknown location' : countryName(row.country) || row.country}
                </span>
              </span>
              <span className="shrink-0 whitespace-nowrap tabular-nums text-slate-500 dark:text-slate-400">
                <b className="text-gray-900 dark:text-gray-100">{row.visitors}</b> visitors
                {showRegistered ? (
                  <>
                    {' · '}
                    <b className="text-gray-900 dark:text-gray-100">{row.registered || 0}</b> registered
                  </>
                ) : (
                  <span className="ml-1 text-slate-400">{share}%</span>
                )}
              </span>
            </div>
            <div className="mt-1 ml-6 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-white/10">
              <div
                className="flex h-full overflow-hidden rounded-full"
                style={{ width: `${Math.max(weight(row) > 0 ? 2 : 0, (weight(row) / max) * 100)}%` }}
              >
                <div className="h-full bg-[#3B82F6]" style={{ width: `${weight(row) ? (row.visitors / weight(row)) * 100 : 0}%` }} />
                <div
                  className="h-full bg-[#93C5FD] dark:bg-[#3B82F6]/45"
                  style={{ width: `${weight(row) ? ((row.registered || 0) / weight(row)) * 100 : 0}%` }}
                />
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
