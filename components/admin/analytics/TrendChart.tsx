'use client';

import { useState } from 'react';

export type TrendPoint = { day: string; views: number; visitors: number; actions: number };

const label = (day: string) => {
  const date = new Date(`${day}T00:00:00`);
  return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' }).format(date);
};

/**
 * Hand-rolled SVG line/area chart: the project has no chart dependency, so the
 * admin analytics charts stay on plain SVG like the rest of the dashboard.
 */
export default function TrendChart({ data }: { data: TrendPoint[] }) {
  const [hover, setHover] = useState<number | null>(null);

  const width = 760;
  const height = 250;
  const pad = { top: 18, right: 16, bottom: 26, left: 40 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;

  const peak = Math.max(4, ...data.map((point) => Math.max(point.views, point.visitors, point.actions)));
  const max = Math.max(4, Math.ceil(peak / 4) * 4);
  const base = pad.top + innerH;

  const x = (index: number) => pad.left + (data.length <= 1 ? innerW / 2 : (index / (data.length - 1)) * innerW);
  const y = (value: number) => base - (Math.min(value, max) / max) * innerH;

  const line = (key: keyof TrendPoint) =>
    data.map((point, index) => `${x(index)},${y(Number(point[key]))}`).join(' ');

  const areaPath = data.length
    ? `M${x(0)},${base} L${line('views').split(' ').join(' L')} L${x(data.length - 1)},${base} Z`
    : '';

  const ticks = [0, 0.25, 0.5, 0.75, 1].map((ratio) => ({ value: Math.round(max * ratio), y: base - innerH * ratio }));
  const tickEvery = Math.max(1, Math.ceil(data.length / 7));
  const active = hover !== null ? data[hover] : null;

  return (
    <div className="relative mt-4">
      <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full overflow-visible" role="img" aria-label="Engagement trend">
        <defs>
          <linearGradient id="trendArea" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#60A5FA" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#60A5FA" stopOpacity="0" />
          </linearGradient>
        </defs>

        {ticks.map((tick) => (
          <g key={tick.value}>
            <line
              x1={pad.left}
              x2={pad.left + innerW}
              y1={tick.y}
              y2={tick.y}
              stroke="currentColor"
              strokeWidth="0.75"
              className="text-slate-200 dark:text-white/10"
            />
            <text x={pad.left - 8} y={tick.y + 3.5} textAnchor="end" className="fill-slate-400 text-[9px]">
              {tick.value}
            </text>
          </g>
        ))}

        {areaPath && <path d={areaPath} fill="url(#trendArea)" />}
        <polyline points={line('views')} fill="none" stroke="#3B82F6" strokeWidth="2" strokeLinejoin="round" />
        <polyline
          points={line('visitors')}
          fill="none"
          stroke="#22C55E"
          strokeWidth="1.75"
          strokeLinejoin="round"
        />
        <polyline
          points={line('actions')}
          fill="none"
          stroke="#F59E0B"
          strokeWidth="1.5"
          strokeDasharray="4 3"
          strokeLinejoin="round"
        />

        {data.map((point, index) => (
          <g key={point.day}>
            {data.length <= 31 && (
              <circle cx={x(index)} cy={y(point.views)} r={data.length === 1 ? 3.5 : 2} fill="#3B82F6" />
            )}
            {hover === index && (
              <>
                <line x1={x(index)} x2={x(index)} y1={pad.top} y2={base} stroke="#94A3B8" strokeWidth="1" strokeDasharray="3 3" />
                <circle cx={x(index)} cy={y(point.views)} r="4" fill="#3B82F6" stroke="white" strokeWidth="1.5" />
                <circle cx={x(index)} cy={y(point.visitors)} r="3.5" fill="#22C55E" stroke="white" strokeWidth="1.5" />
              </>
            )}
            <rect
              x={x(index) - innerW / Math.max(1, data.length * 2)}
              y={pad.top}
              width={innerW / Math.max(1, data.length) + 2}
              height={innerH}
              fill="transparent"
              onMouseEnter={() => setHover(index)}
              onMouseLeave={() => setHover(null)}
            />
          </g>
        ))}

        {data.map((point, index) =>
          index % tickEvery === 0 || index === data.length - 1 ? (
            <text key={`${point.day}-label`} x={x(index)} y={height - 6} textAnchor="middle" className="fill-slate-400 text-[9px]">
              {label(point.day)}
            </text>
          ) : null
        )}
      </svg>

      {active && (
        <div
          className="pointer-events-none absolute top-2 z-10 min-w-[132px] -translate-x-1/2 rounded-lg border border-slate-200 bg-white p-2.5 text-xs shadow-lg dark:border-gray-700 dark:bg-gray-900"
          style={{ left: `${(x(hover!) / width) * 100}%` }}
        >
          <p className="font-semibold text-gray-900 dark:text-gray-100">{label(active.day)}</p>
          <div className="mt-1.5 space-y-1 text-slate-600 dark:text-slate-300">
            <p className="flex justify-between gap-3">
              <span className="flex items-center gap-1.5"><i className="h-1.5 w-1.5 rounded-full bg-blue-500" />Views</span>
              <b className="text-gray-900 dark:text-gray-100">{active.views}</b>
            </p>
            <p className="flex justify-between gap-3">
              <span className="flex items-center gap-1.5"><i className="h-1.5 w-1.5 rounded-full bg-green-500" />Visitors</span>
              <b className="text-gray-900 dark:text-gray-100">{active.visitors}</b>
            </p>
            <p className="flex justify-between gap-3">
              <span className="flex items-center gap-1.5"><i className="h-1.5 w-1.5 rounded-full bg-amber-500" />Actions</span>
              <b className="text-gray-900 dark:text-gray-100">{active.actions}</b>
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
