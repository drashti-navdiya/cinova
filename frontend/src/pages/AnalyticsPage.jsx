import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Clock,
  DoorOpen,
  Film,
  Loader2,
  Play,
  PlusSquare,
  RefreshCw,
} from 'lucide-react';
import api from '../services/api';

const RANGE_OPTIONS = [
  { id: '7d', label: 'Last 7 Days' },
  { id: '30d', label: 'Last 30 Days' },
  { id: '90d', label: 'Last 90 Days' },
];

function formatWatchTime(seconds = 0) {
  const s = Math.max(0, Math.round(Number(seconds) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m`;
  return `${s}s`;
}

function formatActivityTime(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('en-IN', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  });
}

function WatchActivityChart({ data = [] }) {
  const [hoverIdx, setHoverIdx] = useState(null);
  const width = 640;
  const height = 240;
  const padL = 48;
  const padR = 14;
  const padT = 20;
  const padB = 34;

  const hasData = data.some((d) => Number(d.seconds || 0) > 0);
  if (!data.length || !hasData) {
    return (
      <div className="flex h-[240px] flex-col items-center justify-center rounded-lg border border-dashed border-cinova-border bg-cinova-secondary px-6 text-center">
        <Clock className="h-6 w-6 text-cinova-muted" strokeWidth={1.5} />
        <p className="mt-2.5 text-sm font-medium text-cinova-text">No activity yet</p>
        <p className="mt-1 text-xs text-cinova-muted">
          Your daily watch time will appear here after you watch a video.
        </p>
      </div>
    );
  }

  const maxSec = Math.max(60, ...data.map((d) => Number(d.seconds || 0)));
  const chartW = width - padL - padR;
  const chartH = height - padT - padB;
  const stepX = chartW / Math.max(1, data.length);
  const barW = Math.max(4, Math.min(34, stepX * 0.54));
  const labelEvery = data.length <= 8 ? 1 : data.length <= 32 ? 5 : 15;

  const ticks = [0, 0.5, 1];
  const hovered = hoverIdx !== null ? data[hoverIdx] : null;

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${width} ${height}`} className="h-[240px] w-full overflow-visible">
        {ticks.map((t) => {
          const y = padT + chartH - t * chartH;
          return (
            <g key={t}>
              <line
                x1={padL}
                y1={y}
                x2={width - padR}
                y2={y}
                stroke="var(--cinova-border)"
                strokeDasharray="3 4"
              />
              <text
                x={padL - 8}
                y={y + 3}
                textAnchor="end"
                fill="var(--cinova-text-muted)"
                fontSize="10"
                fontFamily="monospace"
              >
                {formatWatchTime(maxSec * t)}
              </text>
            </g>
          );
        })}

        {data.map((item, i) => {
          const secs = Number(item.seconds || 0);
          const barH = secs > 0 ? Math.max(4, (secs / maxSec) * chartH) : 0;
          const x = padL + i * stepX + (stepX - barW) / 2;
          const y = padT + chartH - barH;
          const isHovered = hoverIdx === i;
          const showLabel = i % labelEvery === 0 || i === data.length - 1;

          return (
            <g
              key={item.date}
              onMouseEnter={() => setHoverIdx(i)}
              onMouseLeave={() => setHoverIdx(null)}
              className="cursor-pointer"
            >
              <rect
                x={padL + i * stepX}
                y={padT}
                width={stepX}
                height={chartH + 10}
                fill="transparent"
              />
              {barH > 0 && (
                <rect
                  x={x}
                  y={y}
                  width={barW}
                  height={barH}
                  rx="4"
                  fill="var(--cinova-gold)"
                  fillOpacity={isHovered ? 1 : 0.85}
                />
              )}
              {showLabel && (
                <text
                  x={padL + i * stepX + stepX / 2}
                  y={height - 10}
                  textAnchor="middle"
                  fill={isHovered ? 'var(--cinova-text)' : 'var(--cinova-text-muted)'}
                  fontSize="10"
                >
                  {item.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>

      {hovered && (
        <div className="surface-popover pointer-events-none absolute right-2 top-0 rounded-lg px-3 py-1.5 text-[11px]">
          <p className="font-semibold text-cinova-text">{hovered.label}</p>
          <p className="font-mono text-cinova-gold-text">{formatWatchTime(hovered.seconds)}</p>
        </div>
      )}
    </div>
  );
}

function getActivityMeta(type) {
  if (type === 'room_create') {
    return { Icon: PlusSquare, label: 'Created' };
  }
  if (type === 'room_join') {
    return { Icon: DoorOpen, label: 'Joined' };
  }
  return { Icon: Play, label: 'Watched' };
}

export default function AnalyticsPage() {
  const [range, setRange] = useState('7d');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const loadAnalytics = useCallback(async (selectedRange, isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    setError('');
    try {
      const res = await api.get('/analytics/me', { params: { range: selectedRange } });
      setData(res.data);
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to load your analytics right now.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadAnalytics(range, !loading);
  }, [range]); // eslint-disable-line react-hooks/exhaustive-deps

  const summary = data?.summary || {};
  const dailyWatch = data?.dailyWatch || [];
  const recentActivity = data?.recentActivity || [];
  const roomsCreated = Number(summary.roomsCreated || 0);

  const cards = [
    {
      label: 'Total Watch Time',
      value: formatWatchTime(summary.totalWatchSeconds),
      detail: 'Actual playback time',
      icon: Clock,
    },
    {
      label: 'Videos Watched',
      value: String(summary.videosWatched || 0),
      detail: 'Unique videos watched',
      icon: Film,
    },
    {
      label: 'Rooms Joined',
      value: String(summary.roomsJoined || 0),
      detail: roomsCreated > 0 ? `${roomsCreated} hosted by you` : 'Rooms you entered',
      icon: DoorOpen,
    },
    {
      label: 'Days Active',
      value: String(summary.daysActive || 0),
      detail: 'Days active in period',
      icon: Activity,
    },
  ];

  if (loading) {
    return (
      <div className="mx-auto flex min-h-[60vh] max-w-6xl items-center justify-center px-4">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-cinova-gold" />
        <span className="text-sm text-cinova-muted">Loading your analytics...</span>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-7 sm:px-6 sm:py-10">
      {/* Header & Range Filters */}
      <header className="flex flex-col justify-between gap-4 border-b border-cinova-border pb-5 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.18em] text-cinova-gold-text">
            Personal Insights
          </p>
          <h1 className="font-display mt-1.5 text-2xl font-bold tracking-tight text-cinova-text sm:text-3xl">
            Analytics
          </h1>
          <p className="mt-1 text-sm text-cinova-secondary-text">
            Your viewing time, rooms, and recent activity (Asia/Kolkata).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-cinova-border bg-cinova-secondary p-0.5">
            {RANGE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setRange(opt.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  range === opt.id
                    ? 'bg-cinova-gold text-cinova-on-gold'
                    : 'text-cinova-secondary-text hover:text-cinova-text'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={refreshing}
            onClick={() => loadAnalytics(range, true)}
            aria-label="Refresh analytics"
            className="btn-secondary inline-flex h-[34px] w-[34px] items-center justify-center rounded-lg"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </header>

      {error && (
        <div className="badge-danger rounded-lg px-4 py-3 text-xs sm:text-sm">{error}</div>
      )}

      {/* 4 Main Personal KPI Cards */}
      <section className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {cards.map(({ label, value, detail, icon: Icon }) => (
          <div key={label} className="surface-card rounded-xl p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-cinova-secondary-text">{label}</span>
              <Icon className="h-4 w-4 shrink-0 text-cinova-gold-text" strokeWidth={1.75} />
            </div>
            <p className="font-display mt-3.5 text-2xl font-bold tracking-tight text-cinova-text sm:text-3xl">
              {value}
            </p>
            <p className="mt-1.5 text-xs text-cinova-muted">{detail}</p>
          </div>
        ))}
      </section>

      {/* Two Visualizations: Watch Activity + Recent Activity */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="surface-card rounded-xl p-5 sm:p-6 lg:col-span-7">
          <div className="mb-5 flex items-baseline justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-cinova-text">
                Watch Activity
              </h2>
              <p className="mt-0.5 text-xs text-cinova-muted">
                Daily watch time ({RANGE_OPTIONS.find((r) => r.id === range)?.label})
              </p>
            </div>
          </div>

          <WatchActivityChart data={dailyWatch} />
        </div>

        <div className="surface-card flex flex-col rounded-xl p-5 sm:p-6 lg:col-span-5">
          <div className="mb-4">
            <h2 className="font-display text-base font-semibold text-cinova-text">
              Recent Activity
            </h2>
            <p className="mt-0.5 text-xs text-cinova-muted">Your latest sessions and rooms</p>
          </div>

          {recentActivity.length === 0 ? (
            <div className="flex flex-1 min-h-[200px] flex-col items-center justify-center rounded-lg border border-dashed border-cinova-border bg-cinova-secondary px-6 text-center">
              <Activity className="h-6 w-6 text-cinova-muted" strokeWidth={1.5} />
              <p className="mt-2.5 text-sm font-medium text-cinova-text">No activity yet</p>
              <p className="mt-1 text-xs text-cinova-muted">
                Watch a video or join a room to see your timeline here.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-cinova-border-subtle">
              {recentActivity.map((item) => {
                const { Icon } = getActivityMeta(item.type);
                return (
                  <li key={item.id} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-cinova-border bg-cinova-secondary text-cinova-gold-text">
                      <Icon className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-cinova-text">{item.title}</p>
                      <p className="mt-0.5 truncate text-xs text-cinova-muted">
                        {item.subtitle}
                        {item.type === 'watch' && item.durationSeconds > 0
                          ? ` · ${formatWatchTime(item.durationSeconds)}`
                          : ''}
                      </p>
                    </div>
                    <span className="shrink-0 whitespace-nowrap pt-0.5 text-[11px] text-cinova-muted">
                      {formatActivityTime(item.occurredAt)}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
