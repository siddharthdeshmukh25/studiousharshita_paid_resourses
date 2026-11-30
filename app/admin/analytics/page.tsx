'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  CalendarDays,
  ChevronDown,
  Clock,
  Eye,
  Globe2,
  MousePointer2,
  RefreshCw,
  TrendingUp,
  Users,
} from 'lucide-react';
import AdminLayout from '@/components/admin/AdminLayout';
import KPICard from '@/components/admin/KPICard';
import TrendChart from '@/components/admin/analytics/TrendChart';
import VisitCalendar, { type DayStats } from '@/components/admin/analytics/VisitCalendar';
import ActivitySquares from '@/components/admin/analytics/ActivitySquares';
import WorldVisitorMap, { type CountryVisitors } from '@/components/admin/analytics/WorldVisitorMap';
import CountryList from '@/components/admin/analytics/CountryList';

type RangeKey = '1d' | '7d' | '30d' | '90d' | '365d';
type Totals = { views: number; visitors: number; actions: number };
type Breakdown = { label: string; value: number };
type Overview = {
  success: boolean;
  generatedAt: string;
  range: { key: RangeKey; days: number; from: string; to: string };
  today: string;
  monthRange: { from: string; to: string };
  selectedDay: string | null;
  kpis: {
    today: Totals;
    week: Totals;
    month: Totals;
    allTimeViews: number;
    registeredSessions: { today: number; week: number };
  };
  daily: { day: string; views: number; visitors: number; actions: number }[];
  countries: CountryVisitors[];
  devices: Breakdown[];
  sources: Breakdown[];
  hourly: { hour: number; count: number }[];
  dayDetail:
    | (Totals & {
        date: string;
        countries: CountryVisitors[];
        devices: Breakdown[];
        sources: Breakdown[];
        hourly: { hour: number; count: number }[];
      })
    | null;
};

const RANGES: { key: RangeKey; label: string }[] = [
  { key: '1d', label: 'Today' },
  { key: '7d', label: '7 days' },
  { key: '30d', label: '30 days' },
  { key: '90d', label: '90 days' },
  { key: '365d', label: '1 year' },
];

const prettyDay = (day: string) => {
  if (!day) return '—';
  const date = new Date(`${day}T00:00:00`);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
    .format(date);
};

const label = (value: string) => value.replaceAll('_', ' ');

const shortDay = (day: string) => {
  if (!day) return '—';
  const date = new Date(`${day}T00:00:00`);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' }).format(date);
};

function BreakdownBars({ title, icon, data }: { title: string; icon: React.ReactNode; data: Breakdown[] }) {
  const max = Math.max(1, ...data.map((item) => item.value));
  return (
    <section className="rounded-xl border border-slate-200 bg-gray-50 p-5 dark:border-gray-800 dark:bg-gray-900">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold capitalize text-gray-900 dark:text-gray-100">{title}</h3>
        <span className="text-slate-400">{icon}</span>
      </div>
      <div className="mt-4 space-y-3.5">
        {data.slice(0, 6).map((item) => (
          <div key={item.label}>
            <div className="mb-1.5 flex justify-between text-xs">
              <span className="capitalize text-slate-600 dark:text-slate-300">{label(item.label)}</span>
              <span className="font-medium text-gray-900 dark:text-gray-100">{item.value}</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-white/10">
              <div className="h-full rounded-full bg-[#60A5FA]" style={{ width: `${(item.value / max) * 100}%` }} />
            </div>
          </div>
        ))}
        {!data.length && <p className="text-sm text-slate-500 dark:text-slate-400">No tracked data yet.</p>}
      </div>
    </section>
  );
}

/** Compact labelled bars for the day-details device/source lists. */
function MiniBars({ data }: { data: Breakdown[] }) {
  const max = Math.max(1, ...data.map((item) => item.value));
  return (
    <div className="space-y-2.5">
      {data.map((item) => (
        <div key={item.label}>
          <div className="flex justify-between text-xs">
            <span className="capitalize text-slate-600 dark:text-slate-300">{label(item.label)}</span>
            <b className="text-gray-900 dark:text-gray-100">{item.value}</b>
          </div>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-white/10">
            <div
              className="h-full rounded-full bg-[#3B82F6]"
              style={{ width: `${Math.max(2, (item.value / max) * 100)}%` }}
            />
          </div>
        </div>
      ))}
      {!data.length && <p className="text-xs text-slate-400">No data</p>}
    </div>
  );
}

function HourlyBars({ data, title }: { data: { hour: number; count: number }[]; title: string }) {
  const max = Math.max(1, ...data.map((item) => item.count));
  const hours = Array.from({ length: 24 }, (_, hour) => data.find((item) => item.hour === hour)?.count || 0);
  return (
    <section className="rounded-xl border border-slate-200 bg-gray-50 p-5 dark:border-gray-800 dark:bg-gray-900">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold text-gray-900 dark:text-gray-100">{title}</h3>
        <Clock className="h-4 w-4 text-slate-400" />
      </div>
      <div className="mt-4 flex h-28 items-end gap-[3px]">
        {hours.map((count, hour) => (
          <div
            key={hour}
            className="group relative flex h-full flex-1 items-end"
            title={`${String(hour).padStart(2, '0')}:00 · ${count} events`}
          >
            <div
              className="w-full rounded-t bg-[#60A5FA] transition group-hover:bg-[#3B82F6]"
              style={{ height: `${Math.max(count ? 6 : 2, (count / max) * 100)}%` }}
            />
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex justify-between text-[10px] text-slate-400">
        <span>12am</span><span>6am</span><span>12pm</span><span>6pm</span><span>11pm</span>
      </div>
    </section>
  );
}

export default function AdminAnalyticsPage() {
  const [range, setRange] = useState<RangeKey>('30d');
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [allCountries, setAllCountries] = useState(false);
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState('');
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ range });
    if (selectedDay) params.set('day', selectedDay);

    const run = async () => {
      try {
        const response = await fetch(`/api/admin/analytics/overview?${params.toString()}`, {
          cache: 'no-store',
          signal: controller.signal,
        });
        if (!response.ok) throw new Error(`Analytics request failed (${response.status})`);
        setData((await response.json()) as Overview);
        setError('');
      } catch (requestError) {
        if (controller.signal.aborted) return;
        console.error(requestError);
        setError('Analytics could not be loaded. Please refresh and try again.');
      }
    };

    void run();
    return () => controller.abort();
  }, [range, selectedDay, refreshTick]);

  // Loading until the newest selection has data (avoids setting state from the effect).
  const loading = !data || data.range.key !== range || (data.selectedDay ?? null) !== selectedDay;

  const dayMap = useMemo(() => {
    const map: Record<string, DayStats> = {};
    for (const entry of data?.daily || []) {
      map[entry.day] = { views: entry.views, visitors: entry.visitors, actions: entry.actions };
    }
    return map;
  }, [data]);

  const trend = useMemo(() => (data?.daily || []).slice(-(data?.range.days || 30)), [data]);
  const today = data?.today || '';
  const rangeDays = data?.range.days ?? 30;
  const singleDay = rangeDays <= 1;
  const rangesTotal = useMemo(
    () =>
      trend.reduce(
        (sum, entry) => ({
          views: sum.views + entry.views,
          visitors: sum.visitors + entry.visitors,
        }),
        { views: 0, visitors: 0 }
      ),
    [trend]
  );

  const weekChange = useMemo(() => {
    if (!data) return null;
    const current = data.kpis.week.visitors;
    const previous = data.daily
      .slice(-14, -7)
      .reduce((sum, entry) => sum + entry.visitors, 0);
    if (!previous) return null;
    const change = Math.round(((current - previous) / previous) * 100);
    return { value: `${Math.abs(change)}% vs last week`, isPositive: change >= 0 };
  }, [data]);

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[.16em] text-blue-600 dark:text-blue-400">Performance</p>
            <h1 className="mt-1 text-2xl font-semibold tracking-[-.045em] text-gray-900 dark:text-gray-100 sm:text-3xl">Analytics</h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Visitors by country, daily traffic, engagement and per-day drill-down.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-lg border border-slate-200 bg-gray-50 p-1 dark:border-gray-800 dark:bg-gray-900">
              {RANGES.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setRange(item.key)}
                  className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition ${
                    range === item.key
                      ? 'bg-[#60A5FA] text-white'
                      : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/5'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setRefreshTick((tick) => tick + 1)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-gray-50 px-2.5 py-2 text-xs font-medium text-slate-600 transition hover:bg-slate-100 dark:border-gray-800 dark:bg-gray-900 dark:text-slate-300 dark:hover:bg-white/5"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>

        {error ? (
          <p className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-800 dark:bg-red-900/20 dark:text-red-400">
            {error}
          </p>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <KPICard title="Today's visitors" value={data?.kpis.today.visitors ?? 0} icon={<Users className="h-5 w-5" />} />
              <KPICard title="Today's page views" value={data?.kpis.today.views ?? 0} icon={<Eye className="h-5 w-5" />} />
              <KPICard
                title="This week visitors"
                value={data?.kpis.week.visitors ?? 0}
                icon={<TrendingUp className="h-5 w-5" />}
                trend={weekChange || undefined}
              />
              <KPICard title="This week page views" value={data?.kpis.week.views ?? 0} icon={<MousePointer2 className="h-5 w-5" />} />
            </div>

            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <KPICard title="Last 30 days visitors" value={data?.kpis.month.visitors ?? 0} icon={<Users className="h-5 w-5" />} />
              <KPICard title="All-time page views" value={data?.kpis.allTimeViews ?? 0} icon={<BarChart3 className="h-5 w-5" />} />
              <KPICard title="Logged-in sessions today" value={data?.kpis.registeredSessions.today ?? 0} icon={<Users className="h-5 w-5" />} />
              <KPICard
                title={selectedDay ? `Visitors on ${prettyDay(selectedDay)}` : singleDay ? 'Visitors today' : `Visitors · last ${rangeDays} days`}
                value={selectedDay ? data?.dayDetail?.visitors ?? 0 : rangesTotal.visitors}
                icon={<CalendarDays className="h-5 w-5" />}
              />
            </div>

            <section className="rounded-xl border border-slate-200 bg-gray-50 p-5 dark:border-gray-800 dark:bg-gray-900">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="font-semibold text-gray-900 dark:text-gray-100">Engagement trend</h2>
                  <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                    {singleDay ? 'Today' : `Last ${rangeDays} days`} · page views, unique visitors and customer actions
                  </p>
                </div>
                <div className="flex flex-wrap gap-4 text-xs text-slate-500 dark:text-slate-400">
                  <span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-blue-500" />Page views</span>
                  <span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-green-500" />Visitors</span>
                  <span className="flex items-center gap-1.5"><i className="h-0.5 w-3 bg-amber-500" />Actions</span>
                </div>
              </div>
              <TrendChart data={trend} />
              <div className="mt-4 grid gap-3 border-t border-slate-200 pt-4 text-xs text-slate-500 dark:border-gray-800 dark:text-slate-400 sm:grid-cols-3">
                <p>Range total: <b className="text-gray-900 dark:text-gray-100">{rangesTotal.views}</b> views</p>
                <p>Range visitors: <b className="text-gray-900 dark:text-gray-100">{rangesTotal.visitors}</b></p>
                <p>Busiest day: <b className="text-gray-900 dark:text-gray-100">{prettyDay([...trend].sort((a, b) => b.visitors - a.visitors)[0]?.day || today)}</b></p>
              </div>
            </section>

            <div className="grid gap-5 xl:grid-cols-[1fr_1fr]">
              <section className="rounded-xl border border-slate-200 bg-gray-50 p-5 dark:border-gray-800 dark:bg-gray-900">
                <div className="flex items-start justify-between">
                  <div>
                    <h2 className="font-semibold text-gray-900 dark:text-gray-100">Visit calendar</h2>
                    <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                      Pick any date to see that day&apos;s visitors
                    </p>
                  </div>
                  <CalendarDays className="h-4 w-4 text-slate-400" />
                </div>
                <div className="mt-4">
                  <VisitCalendar days={dayMap} today={today} selected={selectedDay} onSelect={setSelectedDay} />
                </div>
              </section>

              <section className="rounded-xl border border-slate-200 bg-gray-50 p-5 dark:border-gray-800 dark:bg-gray-900">
                <div className="flex items-start justify-between">
                  <div>
                    <h2 className="font-semibold text-gray-900 dark:text-gray-100">
                      {selectedDay ? prettyDay(selectedDay) : 'Day details'}
                    </h2>
                    <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                      {selectedDay ? 'Traffic for the selected date' : 'Select a date in the calendar or the grid below'}
                    </p>
                  </div>
                  <Clock className="h-4 w-4 text-slate-400" />
                </div>

                {selectedDay && data?.dayDetail ? (
                  <div className="mt-4 space-y-4">
                    <div className="grid grid-cols-3 gap-2 text-center">
                      {[
                        { label: 'Visitors', value: data.dayDetail.visitors },
                        { label: 'Page views', value: data.dayDetail.views },
                        { label: 'Actions', value: data.dayDetail.actions },
                      ].map((item) => (
                        <div key={item.label} className="rounded-lg border border-slate-200 bg-white p-2.5 dark:border-gray-700 dark:bg-gray-950">
                          <p className="text-lg font-semibold text-gray-900 dark:text-gray-100">{item.value}</p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">{item.label}</p>
                        </div>
                      ))}
                    </div>

                    <div>
                      <p className="mb-2 text-xs font-medium uppercase tracking-wide text-slate-400">Countries</p>
                      <CountryList countries={data.dayDetail.countries} limit={5} />
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <p className="mb-1.5 text-xs font-medium uppercase tracking-wide text-slate-400">Devices</p>
                        <MiniBars data={data.dayDetail.devices} />
                      </div>
                      <div>
                        <p className="mb-1.5 text-xs font-medium uppercase tracking-wide text-slate-400">Sources</p>
                        <MiniBars data={data.dayDetail.sources} />
                      </div>
                    </div>

                    <HourlyBars title="Hourly traffic (IST)" data={data.dayDetail.hourly} />
                  </div>
                ) : (
                  <div className="mt-10 flex flex-col items-center justify-center gap-2 text-center text-sm text-slate-500 dark:text-slate-400">
                    <CalendarDays className="h-8 w-8 text-slate-300 dark:text-slate-600" />
                    <p>Select a date to see that day&apos;s visitors, countries and hourly traffic.</p>
                  </div>
                )}
              </section>
            </div>

            <section className="rounded-xl border border-slate-200 bg-gray-50 p-5 dark:border-gray-800 dark:bg-gray-900">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="font-semibold text-gray-900 dark:text-gray-100">Year at a glance</h2>
                  <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                    One square is one day · last 365 days · click to open that day
                  </p>
                </div>
                <span className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  {prettyDay(today)} · <b className="text-gray-900 dark:text-gray-100">{data?.kpis.today.visitors ?? 0}</b> today
                </span>
              </div>
              <div className="mt-4">
                <ActivitySquares days={dayMap} today={today} selected={selectedDay} onSelect={setSelectedDay} />
              </div>
            </section>

            <div className="grid gap-5 xl:grid-cols-[1.6fr_1fr]">
              <section className="rounded-xl border border-slate-200 bg-gray-50 p-5 dark:border-gray-800 dark:bg-gray-900">
                <div className="flex items-start justify-between">
                  <div>
                    <h2 className="font-semibold text-gray-900 dark:text-gray-100">Geography</h2>
                    <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                      Visitors this month ({shortDay(data?.monthRange.from || '')} – {shortDay(data?.monthRange.to || '')}{' '}
                      {(data?.monthRange.to || '').slice(0, 4)}) · registered users are all time
                    </p>
                  </div>
                  <Globe2 className="h-4 w-4 text-slate-400" />
                </div>
                <div className="mt-4">
                  <WorldVisitorMap countries={data?.countries || []} />
                </div>
                <div className="mt-5 border-t border-slate-200 pt-4 dark:border-gray-800">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-3">
                      <p className="text-xs font-medium uppercase tracking-wide text-slate-400">
                        All countries · {data?.countries.length || 0}
                      </p>
                      <span className="flex items-center gap-2 text-[11px] text-slate-400">
                        <span className="flex items-center gap-1">
                          <i className="h-2 w-3 rounded-sm bg-[#3B82F6]" /> Visitors
                        </span>
                        <span className="flex items-center gap-1">
                          <i className="h-2 w-3 rounded-sm bg-[#93C5FD]" /> Registered
                        </span>
                      </span>
                    </div>
                    {(data?.countries.length || 0) > 6 && (
                      <button
                        type="button"
                        onClick={() => setAllCountries((value) => !value)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-100 dark:border-gray-700 dark:bg-gray-950 dark:text-slate-300 dark:hover:bg-white/5"
                      >
                        {allCountries ? 'Show less' : `View all ${data?.countries.length} countries`}
                        <ChevronDown className={`h-3.5 w-3.5 transition ${allCountries ? 'rotate-180' : ''}`} />
                      </button>
                    )}
                  </div>
                  <div className={allCountries ? 'mt-3 max-h-[26rem] overflow-y-auto pr-1' : 'mt-3'}>
                    <CountryList
                      countries={data?.countries || []}
                      limit={allCountries ? 999 : 6}
                      showRegistered
                    />
                  </div>
                </div>
              </section>

              <div className="grid gap-5">
                <BreakdownBars title="Devices" icon={<Users className="h-4 w-4" />} data={data?.devices || []} />
                <BreakdownBars title="Traffic sources" icon={<Globe2 className="h-4 w-4" />} data={data?.sources || []} />
              </div>
            </div>

            <section className="rounded-xl border border-slate-200 bg-gray-50 p-5 dark:border-gray-800 dark:bg-gray-900">
              <HourlyBars title={`Hourly traffic · ${singleDay ? 'today' : `last ${rangeDays} days`} (IST)`} data={data?.hourly || []} />
            </section>

            <p className="text-[11px] text-slate-400 dark:text-slate-500">
              Page views and visitors are tracked on resource pages. Days and hours use IST (Asia/Kolkata).
              {data ? ` Data loaded ${new Date(data.generatedAt).toLocaleTimeString('en-IN')}.` : ''}
            </p>
          </>
        )}
      </div>
    </AdminLayout>
  );
}
