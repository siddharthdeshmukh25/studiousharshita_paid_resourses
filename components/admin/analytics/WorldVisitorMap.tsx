'use client';

import { useMemo } from 'react';
import worldMap from '@/lib/world-map-data.json';
import { countryCode, countryName } from '@/lib/countries';

export type CountryVisitors = { country: string; visitors: number; views: number; registered?: number };

/** One solid highlight colour: countries with visitors or sign-ups, nothing else. */
const ACTIVE_FILL = '#3B82F6';

const combined = (entry: CountryVisitors) => entry.visitors + (entry.registered || 0);

/**
 * Choropleth map: every country is a real vector outline from the bundled
 * world map data. Countries where people visited or signed up are filled with a
 * single accent colour (visitors + registered combined), everything else stays
 * neutral — no black gaps and no confusing colour scale.
 */
export default function WorldVisitorMap({ countries }: { countries: CountryVisitors[] }) {
  const byCode = useMemo(() => {
    const map = new Map<string, CountryVisitors>();
    for (const entry of countries) {
      const code = countryCode(entry.country) || entry.country.toUpperCase();
      const existing = map.get(code);
      map.set(
        code,
        existing
          ? {
              country: code,
              visitors: existing.visitors + entry.visitors,
              views: existing.views + entry.views,
              registered: (existing.registered || 0) + (entry.registered || 0),
            }
          : { ...entry, country: code }
      );
    }
    return map;
  }, [countries]);

  const activeCodes = useMemo(
    () => new Set([...byCode.entries()].filter(([, entry]) => combined(entry) > 0).map(([code]) => code)),
    [byCode]
  );

  const totals = useMemo(
    () =>
      [...byCode.values()].reduce(
        (sum, entry) => ({
          visitors: sum.visitors + entry.visitors,
          registered: sum.registered + (entry.registered || 0),
        }),
        { visitors: 0, registered: 0 }
      ),
    [byCode]
  );

  // XX (visitors with no geo data) has no shape on the map, so it must not
  // inflate the highlighted-country count.
  const activeOnMap = useMemo(
    () => worldMap.countries.filter((country) => activeCodes.has(country.id)).length,
    [activeCodes]
  );

  return (
    <div>
      <svg
        viewBox={worldMap.viewBox}
        className="h-auto w-full"
        role="img"
        aria-label={`World map: ${activeOnMap} countries with visitors or sign-ups`}
      >
        {worldMap.countries.map((country) => {
          const entry = byCode.get(country.id);
          const active = activeCodes.has(country.id);
          return (
            <path
              key={country.id}
              d={country.path}
              fill={active ? ACTIVE_FILL : undefined}
              className={
                active
                  ? 'stroke-white/70 transition-opacity hover:opacity-75 dark:stroke-gray-900/70'
                  : 'fill-slate-200 stroke-white/70 transition-colors hover:fill-slate-300 dark:fill-[#1b2230] dark:stroke-gray-900/70 dark:hover:fill-[#25303f]'
              }
              strokeWidth="0.5"
            >
              <title>
                {`${countryName(country.id) || country.id}: ${entry?.visitors || 0} visitors, ${
                  entry?.registered || 0
                } registered`}
              </title>
            </path>
          );
        })}
      </svg>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
        <span className="flex items-center gap-1.5">
          Visitors or sign-ups
          <i className="h-2.5 w-4 rounded-sm" style={{ backgroundColor: ACTIVE_FILL }} />
          <span className="ml-1 text-gray-700 dark:text-gray-200">
            {totals.visitors} visitors · {totals.registered} registered
          </span>
        </span>
        <span>{activeOnMap} countries</span>
      </div>
    </div>
  );
}
