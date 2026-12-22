import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Calendar,
  Clock,
  Film,
  Loader2,
  RefreshCw,
  Users,
} from 'lucide-react';
import api from '../services/api';

function formatHoursMinutes(seconds = 0) {
  const s = Math.max(0, Math.round(Number(seconds) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m`;
  return `${s}s`;
}

function WatchTimeChart({ data = [], labelKey = 'label' }) {
  const [hoverIdx, setHoverIdx] = useState(null);
  const width = 640;
  const height = 220;
  const padL = 42;
  const padR = 16;
  const padT = 18;
  const padB = 34;

  const hasData = data.some((d) => Number(d.seconds || 0) > 0);
  if (data.length === 0 || !hasData) {
    return (
      <div className="flex h-52 items-center justify-center rounded-xl border border-dashed border-[#263449] bg-[#050B18] px-4 text-center text-xs text-[#8896AB]">
        Watch a video in any room to start tracking your watch time trend.
      </div>
    );
  }

  const maxSec = Math.max(60, ...data.map((d) => Number(d.seconds || 0)));
  const chartW = width - padL - padR;
  const chartH = height - padT - padB;

  const points = data.map((d, i) => {
    const x = padL + (data.length > 1 ? (i / (data.length - 1)) * chartW : chartW / 2);
    const y = padT + chartH - (Number(d.seconds || 0) / maxSec) * chartH;
    return { x, y, item: d };
  });

  const linePath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(padT + chartH).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padT + chartH).toFixed(1)} Z`;

  const gridTicks = [0, 0.5, 1];
  const hovered = hoverIdx !== null ? points[hoverIdx] : null;

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${width} ${height}`} className="h-52 w-full overflow-visible sm:h-56">
        <defs>
          <linearGradient id="cinovaCleanArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#008CFF" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#008CFF" stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {gridTicks.map((t) => {
          const y = padT + chartH - t * chartH;
          return (
            <g key={t}>
              <line
                x1={padL}
                y1={y}
                x2={width - padR}
                y2={y}
                stroke="#1B263B"
                strokeDasharray="3 4"
              />
              <text
                x={padL - 8}
                y={y + 3}
                textAnchor="end"
                fill="#8896AB"
                fontSize="10"
                fontFamily="monospace"
              >
                {formatHoursMinutes(maxSec * t)}
              </text>
            </g>
          );
        })}

        <path d={areaPath} fill="url(#cinovaCleanArea)" />
        <path
          d={linePath}
          fill="none"
          stroke="#00D4FF"
          strokeWidth="2"
          strokeLinejoin="round"
          strokeLinecap="round"
        />

        {points.map((p, i) => {
          const showLabel = data.length <= 8 || i % 2 === 0 || i === data.length - 1;
          return (
            <g
              key={i}
              onMouseEnter={() => setHoverIdx(i)}
              onMouseLeave={() => setHoverIdx(null)}
              className="cursor-pointer"
            >
              <rect
                x={p.x - chartW / Math.max(1, data.length) / 2}
                y={padT}
                width={chartW / Math.max(1, data.length)}
                height={chartH + 10}
                fill="transparent"
              />
              <circle
                cx={p.x}
                cy={p.y}
                r={hoverIdx === i ? 4.5 : p.item.seconds > 0 ? 2.8 : 1.8}
                fill={hoverIdx === i ? '#FFFFFF' : '#00D4FF'}
                stroke="#101827"
                strokeWidth="1.5"
              />
              {showLabel && (
                <text
                  x={p.x}
                  y={height - 10}
                  textAnchor="middle"
                  fill={hoverIdx === i ? '#FFFFFF' : '#8896AB'}
                  fontSize="10"
                >
                  {p.item[labelKey]}
                </text>
              )}
            </g>
          );
        })}
      </svg>

      {hovered && (
        <div className="pointer-events-none absolute right-2 top-1 rounded-lg border border-[#263449] bg-[#050B18]/95 px-2.5 py-1.5 text-[11px] shadow-lg">
          <p className="font-semibold text-white">{hovered.item[labelKey]}</p>
          <p className="font-mono text-[#00D4FF]">
            {formatHoursMinutes(hovered.item.seconds)}
          </p>
        </div>
      )}
    </div>
  );
}

const getStatusPillClass = (status) => {
  switch (status) {
    case 'completed':
      return 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300';
    case 'live':
      return 'border-[#00D4FF]/40 bg-[#0B1A33] text-[#00D4FF]';
    case 'waiting_room':
      return 'border-amber-500/35 bg-amber-500/10 text-amber-200';
    case 'cancelled':
    case 'expired':
      return 'border-red-500/35 bg-red-500/10 text-red-300';
    default:
      return 'border-[#263449] bg-[#050B18] text-[#B0BAC9]';
  }
};

export default function AnalyticsPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [watchRange, setWatchRange] = useState('daily'); // 'daily' | 'weekly'
  const [activityTab, setActivityTab] = useState('parties'); // 'parties' | 'videos'

  const loadAnalytics = async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    setError('');
    try {
      const res = await api.get('/analytics/me');
      setData(res.data);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load analytics.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadAnalytics();
  }, []);

  if (loading) {
    return (
      <div className="mx-auto flex min-h-[60vh] max-w-6xl items-center justify-center px-4">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-[#00D4FF]" />
        <span className="text-sm text-[#8896AB]">Loading analytics...</span>
      </div>
    );
  }

  const summary = data?.summary || {};
  const party = data?.partyMetrics || {};
  const calls = data?.callMetrics || {};
  const dailyWatch = data?.dailyActivity || [];
  const weeklyWatch = data?.weeklyActivity || [];
  const videos = data?.videoBreakdown || [];
  const recentlyWatched = data?.recentlyWatched || [];
  const recentParties = party.recentParties || [];
  const groups = data?.groupStats || [];
  const statusBreakdown = party.statusBreakdown || [];

  const totalPartyCount = Number(party.totalParties || 0);
  const maxVideoSeconds = Math.max(
    1,
    ...videos.slice(0, 5).map((v) => Number(v.total_watch_seconds || 0))
  );

  const kpis = [
    {
      label: 'Watch Parties',
      value: String(totalPartyCount),
      detail:
        totalPartyCount > 0
          ? `${party.completedParties || 0} completed · ${party.upcomingParties || 0} upcoming`
          : 'No parties scheduled yet',
      icon: Calendar,
    },
    {
      label: 'Total Watched Time',
      value: formatHoursMinutes(summary.totalWatchSeconds),
      detail:
        Number(summary.videosWatched || 0) > 0
          ? `${summary.videosWatched} video${summary.videosWatched === 1 ? '' : 's'} tracked`
          : 'Start watching to track time',
      icon: Clock,
    },
    {
      label: 'Videos Watched',
      value: String(summary.videosWatched || 0),
      detail:
        Number(summary.videosWatched || 0) > 0
          ? `${summary.videosCompleted || 0} completed`
          : 'No videos watched yet',
      icon: Film,
    },
    {
      label: 'Participants',
      value: String(party.totalParticipants || 0),
      detail: `Across ${groups.length} room${groups.length === 1 ? '' : 's'}`,
      icon: Users,
    },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#1B263B] pb-5">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-white">
            Analytics
          </h1>
          <p className="mt-1 text-sm text-[#8896AB]">
            Overview of your watch parties, viewing time, and activity.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={refreshing}
            onClick={() => loadAnalytics(true)}
            className="btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <Link
            to="/dashboard#scheduled-parties"
            className="btn-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold"
          >
            <Calendar className="h-3.5 w-3.5" />
            Schedule Party
          </Link>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-500/40 bg-[#1c090c] px-4 py-3 text-sm text-red-200">
          {error}
        </div>
      )}

      {/* Key Metrics */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {kpis.map(({ label, value, detail, icon: Icon }) => (
          <div
            key={label}
            className="rounded-2xl border border-[#1B263B] bg-[#101827] p-4 sm:p-5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#8896AB]">{label}</span>
              <Icon className="h-4 w-4 shrink-0 text-[#00D4FF]" />
            </div>
            <p className="font-display mt-3 text-2xl font-bold tracking-tight text-white sm:text-3xl">
              {value}
            </p>
            <p className="mt-1 text-[11px] text-[#8896AB]">{detail}</p>
          </div>
        ))}
      </div>

      {/* Primary Row: Watch Time Trend + Party Status / Participation */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="rounded-2xl border border-[#1B263B] bg-[#101827] p-5 lg:col-span-2">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-sm font-bold text-white">Watch Time Trend</h2>
              <p className="mt-0.5 text-xs text-[#8896AB]">
                {watchRange === 'daily' ? 'Last 14 days' : 'Last 8 weeks'}
              </p>
            </div>
            <div className="inline-flex rounded-lg border border-[#263449] bg-[#050B18] p-0.5">
              {['daily', 'weekly'].map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setWatchRange(tab)}
                  className={`rounded-md px-3 py-1 text-[11px] font-semibold capitalize transition-colors ${
                    watchRange === tab
                      ? 'bg-[#008CFF] text-white'
                      : 'text-[#8896AB] hover:text-white'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>

          <WatchTimeChart
            data={watchRange === 'daily' ? dailyWatch : weeklyWatch}
            labelKey={watchRange === 'daily' ? 'label' : 'week'}
          />
        </div>

        <div className="flex flex-col rounded-2xl border border-[#1B263B] bg-[#101827] p-5">
          <h2 className="font-display text-sm font-bold text-white">Participation Summary</h2>
          <p className="mt-0.5 text-xs text-[#8896AB]">Watch party outcomes</p>

          <div className="mt-5 flex-1">
            {totalPartyCount === 0 ? (
              <div className="flex h-full min-h-[150px] items-center justify-center rounded-xl border border-dashed border-[#263449] bg-[#050B18] px-4 text-center text-xs text-[#8896AB]">
                No scheduled watch parties yet.
              </div>
            ) : (
              <div className="space-y-3.5">
                {statusBreakdown.map((item) => {
                  const pct = Math.round((item.count / totalPartyCount) * 100);
                  return (
                    <div key={item.key} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[#B0BAC9]">{item.label}</span>
                        <span className="font-mono font-semibold text-white">
                          {item.count}{' '}
                          <span className="text-[11px] text-[#8896AB]">({pct}%)</span>
                        </span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-[#050B18]">
                        <div
                          className="h-full rounded-full bg-[#008CFF] transition-all duration-300"
                          style={{
                            width: `${Math.max(4, pct)}%`,
                            backgroundColor: item.color || '#008CFF',
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {Number(calls.totalCalls || 0) > 0 && (
            <div className="mt-5 flex items-center justify-between border-t border-[#1B263B] pt-3.5 text-xs">
              <span className="text-[#8896AB]">Calls joined</span>
              <span className="font-mono font-semibold text-white">
                {calls.voiceCalls || 0} voice · {calls.videoCalls || 0} video
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Row: Most-Watched Videos + Recent Activity */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="rounded-2xl border border-[#1B263B] bg-[#101827] p-5">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-sm font-bold text-white">Most-Watched Videos</h2>
              <p className="mt-0.5 text-xs text-[#8896AB]">Ranked by total watch time</p>
            </div>
            <Link to="/history" className="text-xs font-medium text-[#00D4FF] hover:underline">
              History
            </Link>
          </div>

          {videos.length === 0 ? (
            <div className="flex h-40 items-center justify-center rounded-xl border border-dashed border-[#263449] bg-[#050B18] text-xs text-[#8896AB]">
              No videos watched yet.
            </div>
          ) : (
            <div className="space-y-4">
              {videos.slice(0, 5).map((v) => {
                const pct = Math.round((Number(v.total_watch_seconds || 0) / maxVideoSeconds) * 100);
                return (
                  <div key={v.id} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-3 text-xs">
                      <span className="truncate font-medium text-white">{v.title}</span>
                      <span className="shrink-0 font-mono text-[11px] font-semibold text-[#00D4FF]">
                        {formatHoursMinutes(v.total_watch_seconds)}
                      </span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-[#050B18]">
                      <div
                        className="h-full rounded-full bg-[#008CFF]"
                        style={{ width: `${Math.max(4, pct)}%` }}
                      />
                    </div>
                    <p className="truncate text-[11px] text-[#8896AB]">
                      {v.room_title}
                      {v.is_completed ? ' · Completed' : ''}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-[#1B263B] bg-[#101827] p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-sm font-bold text-white">Recent Activity</h2>
              <p className="mt-0.5 text-xs text-[#8896AB]">Latest parties and viewing sessions</p>
            </div>
            <div className="inline-flex rounded-lg border border-[#263449] bg-[#050B18] p-0.5">
              {[
                { id: 'parties', label: 'Parties' },
                { id: 'videos', label: 'Videos' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActivityTab(tab.id)}
                  className={`rounded-md px-3 py-1 text-[11px] font-semibold transition-colors ${
                    activityTab === tab.id
                      ? 'bg-[#008CFF] text-white'
                      : 'text-[#8896AB] hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {activityTab === 'parties' ? (
            recentParties.length === 0 ? (
              <div className="flex h-40 items-center justify-center rounded-xl border border-dashed border-[#263449] bg-[#050B18] text-xs text-[#8896AB]">
                No watch parties recorded yet.
              </div>
            ) : (
              <div className="divide-y divide-[#1B263B]">
                {recentParties.slice(0, 5).map((p) => (
                  <div key={p.id} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-white">{p.title}</p>
                      <p className="mt-0.5 truncate text-[11px] text-[#8896AB]">
                        {new Date(p.scheduled_at_ms).toLocaleDateString(undefined, {
                          month: 'short',
                          day: 'numeric',
                          hour: 'numeric',
                          minute: '2-digit',
                        })}{' '}
                        · {p.participants}/{p.max_participants}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold capitalize ${getStatusPillClass(p.status)}`}
                    >
                      {String(p.status).replace('_', ' ')}
                    </span>
                  </div>
                ))}
              </div>
            )
          ) : recentlyWatched.length === 0 ? (
            <div className="flex h-40 items-center justify-center rounded-xl border border-dashed border-[#263449] bg-[#050B18] text-xs text-[#8896AB]">
              No recent viewing sessions yet.
            </div>
          ) : (
            <div className="divide-y divide-[#1B263B]">
              {recentlyWatched.slice(0, 5).map((item) => (
                <div key={item.id} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-white">{item.title}</p>
                    <p className="mt-0.5 truncate text-[11px] text-[#8896AB]">
                      {item.room_title} ·{' '}
                      {new Date(item.last_watched_at).toLocaleDateString(undefined, {
                        month: 'short',
                        day: 'numeric',
                      })}
                    </p>
                  </div>
                  <span className="shrink-0 font-mono text-[11px] font-semibold text-[#B0BAC9]">
                    {formatHoursMinutes(item.total_watch_seconds)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
