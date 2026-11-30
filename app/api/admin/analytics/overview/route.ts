import { NextRequest, NextResponse } from 'next/server';
import { jwtVerify } from 'jose';
import type { PipelineStage } from 'mongoose';
import connectDB from '@/lib/db/mongodb';
import ResourceAnalytics from '@/models/ResourceAnalytics';
import UserActivity from '@/models/UserActivity';
import User from '@/models/User';
import { countryCode } from '@/lib/countries';

/**
 * Admin analytics overview: visitor counts by day, country, device, source and
 * hour, plus the numbers shown in the KPI boxes and the calendar / heat grid.
 *
 * Days are bucketed in IST (+05:30, no DST) so "today" matches what the admin
 * sees on the wall clock rather than UTC.
 */

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const RANGE_DAYS = { '1d': 1, '7d': 7, '30d': 30, '90d': 90, '365d': 365 } as const;
type RangeKey = keyof typeof RANGE_DAYS;

async function requireAdmin(request: NextRequest) {
  const token = request.cookies.get('admin_token')?.value;
  const secret = process.env.ADMIN_JWT_SECRET;
  if (!token || !secret) return false;
  try {
    await jwtVerify(token, new TextEncoder().encode(secret));
    return true;
  } catch {
    return false;
  }
}

const istDay = (value: Date) =>
  new Date(value.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);

const istDayStart = (day: string) => new Date(`${day}T00:00:00.000+05:30`);

const VIEWS_SUM = { $sum: { $cond: [{ $eq: ['$eventType', 'page_view'] }, 1, 0] } };
const ACTIONS_SUM = { $sum: { $cond: [{ $eq: ['$eventType', 'page_view'] }, 0, 1] } };

const summaryStages: PipelineStage.FacetPipelineStage[] = [
  { $group: { _id: null, views: VIEWS_SUM, actions: ACTIONS_SUM, sessions: { $addToSet: '$sessionId' } } },
  { $project: { _id: 0, views: 1, actions: 1, visitors: { $size: '$sessions' } } },
];

const breakdown = (field: string): PipelineStage[] => [
  { $match: { [field]: { $nin: [null, ''] } } },
  { $group: { _id: `$${field}`, value: { $sum: 1 } } },
  { $project: { _id: 0, label: '$_id', value: 1 } },
  { $sort: { value: -1 } },
  { $limit: 8 },
];

const hourly: PipelineStage[] = [
  { $group: { _id: { $hour: { date: { $add: ['$timestamp', IST_OFFSET_MS] } } }, count: { $sum: 1 } } },
  { $project: { _id: 0, hour: '$_id', count: 1 } },
  { $sort: { hour: 1 } },
];

type CountryEntry = { country: string; visitors: number; views: number; registered: number };

/** Registered accounts per country (all-time, from the saved user profile). */
async function registeredByCountry(): Promise<Map<string, number>> {
  const rows = (await User.aggregate([
    { $match: { country: { $nin: [null, ''] } } },
    { $group: { _id: '$country', count: { $sum: 1 } } },
  ])) as { _id: string; count: number }[];

  const map = new Map<string, number>();
  for (const row of rows) {
    const code = countryCode(row._id) || 'XX';
    map.set(code, (map.get(code) || 0) + (Number(row.count) || 0));
  }
  return map;
}

/**
 * Attach the registered-user count to visitor rows. With `includeRegisteredOnly`
 * the result is the union of both sources, so countries that only have sign-ups
 * (no tracked page views yet) still show up in the full country list.
 */
function withRegistered(
  entries: CountryEntry[],
  registered: Map<string, number>,
  includeRegisteredOnly = false
): CountryEntry[] {
  const merged = new Map<string, CountryEntry>();
  for (const entry of entries) {
    merged.set(entry.country, { ...entry, registered: registered.get(entry.country) || 0 });
  }
  if (includeRegisteredOnly) {
    for (const [code, count] of registered) {
      if (!merged.has(code)) merged.set(code, { country: code, visitors: 0, views: 0, registered: count });
    }
  }
  return [...merged.values()].sort((a, b) => {
    // XX = visits without geo data: keep it below the real countries.
    if (a.country === 'XX') return 1;
    if (b.country === 'XX') return -1;
    return b.visitors + b.registered - (a.visitors + a.registered) || b.visitors - a.visitors;
  });
}

/**
 * Visitors per country for the given match. Rows with no geo data (local IPs,
 * blocked IP lookups) are not thrown away: a signed-in visitor is attributed to
 * the country saved on their profile, anonymous ones land in the XX row so the
 * totals still add up instead of silently showing 0 visitors everywhere.
 */
async function countryBreakdown(match: Record<string, unknown>): Promise<CountryEntry[]> {
  const rows = (await ResourceAnalytics.aggregate([
    { $match: match },
    {
      $group: {
        _id: { country: '$location.country', visitor: '$visitorId' },
        views: VIEWS_SUM,
        sessions: { $addToSet: '$sessionId' },
      },
    },
    { $project: { _id: 0, raw: '$_id.country', visitor: '$_id.visitor', views: 1, sessions: 1 } },
  ])) as { raw?: string | null; visitor?: unknown; views: number; sessions: (string | null)[] }[];

  const unresolvedIds = [
    ...new Set(
      rows.filter((row) => !countryCode(row.raw || '') && row.visitor).map((row) => String(row.visitor))
    ),
  ];
  const profileCountry = new Map<string, string>();
  if (unresolvedIds.length) {
    const users = (await User.find({ _id: { $in: unresolvedIds } })
      .select('country')
      .lean()) as unknown as { _id: unknown; country?: string }[];
    for (const user of users) profileCountry.set(String(user._id), countryCode(user.country || ''));
  }

  // Old rows hold a full country name, newer rows hold the code: merge both.
  const merged = new Map<string, { visitors: Set<string>; views: number }>();
  for (const row of rows) {
    const code =
      countryCode(row.raw || '') || (row.visitor ? profileCountry.get(String(row.visitor)) : '') || 'XX';
    const bucket = merged.get(code) || { visitors: new Set<string>(), views: 0 };
    for (const sessionId of row.sessions || []) if (sessionId) bucket.visitors.add(sessionId);
    bucket.views += Number(row.views) || 0;
    merged.set(code, bucket);
  }

  return [...merged.entries()]
    .map(([country, bucket]) => ({ country, visitors: bucket.visitors.size, views: bucket.views, registered: 0 }))
    .sort((a, b) => b.visitors - a.visitors || b.views - a.views);
}

async function summaryFor(match: Record<string, unknown>) {
  const rows = await ResourceAnalytics.aggregate([{ $match: match }, ...summaryStages] as PipelineStage[]);
  return (rows[0] as { views: number; actions: number; visitors: number } | undefined) || {
    views: 0,
    actions: 0,
    visitors: 0,
  };
}

export async function GET(request: NextRequest) {
  if (!(await requireAdmin(request))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    await connectDB();

    const { searchParams } = new URL(request.url);
    const requestedRange = searchParams.get('range') as RangeKey | null;
    const rangeKey: RangeKey = requestedRange && requestedRange in RANGE_DAYS ? requestedRange : '30d';
    const rangeDays = RANGE_DAYS[rangeKey];

    const dayParam = searchParams.get('day');
    const selectedDay = dayParam && /^\d{4}-\d{2}-\d{2}$/.test(dayParam) ? dayParam : null;

    const now = new Date();
    const today = istDay(now);
    const windowStart = istDayStart(istDay(new Date(now.getTime() - 364 * DAY_MS)));
    const rangeStart = istDayStart(istDay(new Date(now.getTime() - (rangeDays - 1) * DAY_MS)));
    const weekStart = istDayStart(istDay(new Date(now.getTime() - 6 * DAY_MS)));
    const monthStart = istDayStart(istDay(new Date(now.getTime() - 29 * DAY_MS)));
    // Geography is calendar based: 1st of the current IST month until today, so
    // the map resets on its own when a new month starts.
    const calendarMonthStart = istDayStart(`${today.slice(0, 7)}-01`);

    const [dailyRows, rangeCountries, devices, sources, hours, totals, allTimeViews, registered] = await Promise.all([
      ResourceAnalytics.aggregate([
        { $match: { timestamp: { $gte: windowStart } } },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m-%d', date: { $add: ['$timestamp', IST_OFFSET_MS] } } },
            views: VIEWS_SUM,
            actions: ACTIONS_SUM,
            sessions: { $addToSet: '$sessionId' },
          },
        },
        { $project: { _id: 0, day: '$_id', views: 1, actions: 1, visitors: { $size: '$sessions' } } },
        { $sort: { day: 1 } },
      ]) as Promise<{ day: string; views: number; actions: number; visitors: number }[]>,
      countryBreakdown({ timestamp: { $gte: calendarMonthStart } }),
      ResourceAnalytics.aggregate([{ $match: { timestamp: { $gte: rangeStart } } }, ...breakdown('deviceType')]),
      ResourceAnalytics.aggregate([{ $match: { timestamp: { $gte: rangeStart } } }, ...breakdown('trafficSource')]),
      ResourceAnalytics.aggregate([{ $match: { timestamp: { $gte: rangeStart } } }, ...hourly]),
      ResourceAnalytics.aggregate([
        { $match: { timestamp: { $gte: monthStart } } },
        {
          $facet: {
            week: [{ $match: { timestamp: { $gte: weekStart } } }, ...summaryStages],
            month: summaryStages,
            today: [{ $match: { timestamp: { $gte: istDayStart(today) } } }, ...summaryStages],
          },
        },
      ]) as Promise<{ week: unknown[]; month: unknown[]; today: unknown[] }[]>,
      ResourceAnalytics.countDocuments({ eventType: 'page_view' }),
      registeredByCountry(),
    ]);

    const countries = withRegistered(rangeCountries, registered, true);

    const empty = { views: 0, actions: 0, visitors: 0 };
    const totalsRow = totals[0];
    const week = (totalsRow?.week?.[0] as typeof empty) || empty;
    const month = (totalsRow?.month?.[0] as typeof empty) || empty;
    const todayTotals = (totalsRow?.today?.[0] as typeof empty) || empty;

    const dailyMap = new Map(dailyRows.map((row) => [row.day, row]));
    const daily = Array.from({ length: 365 }, (_, index) => {
      const day = istDay(new Date(windowStart.getTime() + index * DAY_MS + IST_OFFSET_MS));
      const row = dailyMap.get(day);
      return {
        day,
        views: Number(row?.views) || 0,
        visitors: Number(row?.visitors) || 0,
        actions: Number(row?.actions) || 0,
      };
    });

    const [registeredToday, registeredWeek] = await Promise.all([
      UserActivity.countDocuments({ action: 'page_view', timestamp: { $gte: istDayStart(today) } }),
      UserActivity.countDocuments({ action: 'page_view', timestamp: { $gte: weekStart } }),
    ]);

    let dayDetail = null;
    if (selectedDay) {
      const dayStart = istDayStart(selectedDay);
      const dayEnd = new Date(dayStart.getTime() + DAY_MS);
      const dayMatch = { timestamp: { $gte: dayStart, $lt: dayEnd } };
      const [summary, dayCountries, dayDevices, daySources, dayHours] = await Promise.all([
        summaryFor(dayMatch),
        countryBreakdown(dayMatch),
        ResourceAnalytics.aggregate([{ $match: dayMatch }, ...breakdown('deviceType')]),
        ResourceAnalytics.aggregate([{ $match: dayMatch }, ...breakdown('trafficSource')]),
        ResourceAnalytics.aggregate([{ $match: dayMatch }, ...hourly]),
      ]);
      dayDetail = {
        date: selectedDay,
        ...summary,
        countries: withRegistered(dayCountries, registered).slice(0, 8),
        devices: dayDevices as { label: string; value: number }[],
        sources: daySources as { label: string; value: number }[],
        hourly: dayHours as { hour: number; count: number }[],
      };
    }

    return NextResponse.json(
      {
        success: true,
        generatedAt: now.toISOString(),
        range: {
          key: rangeKey,
          days: rangeDays,
          from: istDay(rangeStart),
          to: today,
        },
        today,
        monthRange: { from: istDay(calendarMonthStart), to: today },
        selectedDay,
        kpis: {
          today: todayTotals,
          week,
          month,
          allTimeViews,
          registeredSessions: { today: registeredToday, week: registeredWeek },
        },
        daily,
        countries,
        devices: devices as { label: string; value: number }[],
        sources: sources as { label: string; value: number }[],
        hourly: hours as { hour: number; count: number }[],
        dayDetail,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    console.error('Analytics overview error:', error);
    return NextResponse.json({ error: 'Failed to load analytics.' }, { status: 500 });
  }
}
