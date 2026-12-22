import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  Calendar,
  CheckCircle2,
  Clock,
  Film,
  Loader2,
  Mic,
  RefreshCw,
  Timer,
  TrendingDown,
  TrendingUp,
  Trophy,
  Users,
  Video,
} from 'lucide-react';
import api from '../services/api';
import { formatDuration } from '../utils/format';

function formatHoursMinutes(seconds = 0) {
  const s = Math.max(0, Math.round(Number(seconds) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m`;
  return `${s}s`;
}

function TrendBadge({ pct }) {
  if (pct === null || pct === undefined) return null;
  const positive = pct >= 0;
  return (
    <span
      className={`inline-flex items-center gap-0.5 rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold ${
        positive
          ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
          : 'border-red-500/40 bg-red-500/15 text-red-300'
      }`}
    >
      {positive ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
      {positive ? '+' : ''}
      {pct}%
    </span>
  );
}

function StatusDonutChart({ items = [], total = 0 }) {
  const size = 160;
  const stroke = 20;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;

  const segments = useMemo(() => {
    if (!total || items.length === 0) return [];
    let offset = 0;
    return items.map((item) => {
      const frac = item.count / total;
      const length = Math.max(2, frac * circumference);
      const seg = { ...item, length, offset, pct: Math.round(frac * 100) };
      offset += frac * circumference;
      return seg;
    });
  }, [items, total, circumference]);

  if (total === 0 || segments.length === 0) {
    return (
      <div className="flex h-44 items-center justify-center rounded-2xl border border-dashed border-[#263449] bg-[#050B18] text-center text-xs text-[#8896AB]">
        Schedule a watch party to see status distribution.
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row sm:justify-around">
      <div className="relative flex shrink-0 items-center justify-center">
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="#1B263B"
            strokeWidth={stroke}
          />
          {segments.map((seg) => (
            <circle
              key={seg.key}
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke={seg.color}
              strokeWidth={stroke}
              strokeDasharray={`${seg.length} ${circumference}`}
              strokeDashoffset={-seg.offset}
              strokeLinecap="butt"
              className="transition-all duration-500"
            />
          ))}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="font-display text-2xl font-extrabold text-white">{total}</span>
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#8896AB]">
            Parties
          </span>
        </div>
      </div>

      <div className="w-full max-w-[200px] space-y-2">
        {segments.map((seg) => (
          <div key={seg.key} className="flex items-center justify-between gap-2 text-xs">
            <span className="flex items-center gap-2 text-[#B0BAC9]">
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: seg.color }} />
              {seg.label}
            </span>
            <span className="font-mono font-bold text-white">
              {seg.count} <span className="text-[10px] text-[#8896AB]">({seg.pct}%)</span>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function WatchTimeAreaChart({ data = [], labelKey = 'label' }) {
  const [hoverIdx, setHoverIdx] = useState(null);
  const width = 640;
  const height = 210;
  const padL = 38;
  const padR = 16;
  const padT = 18;
  const padB = 34;

  const maxSec = Math.max(60, ...data.map((d) => Number(d.seconds || 0)));
  const chartW = width - padL - padR;
  const chartH = height - padT - padB;

  const points = data.map((d, i) => {
    const x = padL + (data.length > 1 ? (i / (data.length - 1)) * chartW : chartW / 2);
    const y = padT + chartH - (Number(d.seconds || 0) / maxSec) * chartH;
    return { x, y, item: d };
  });

  if (data.length === 0) {
    return (
      <div className="flex h-52 items-center justify-center rounded-2xl border border-dashed border-[#263449] bg-[#050B18] text-xs text-[#8896AB]">
        Play any video in a room to populate your watch time trend.
      </div>
    );
  }

  const linePath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(padT + chartH).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padT + chartH).toFixed(1)} Z`;

  const gridTicks = [0, 0.5, 1];
  const hovered = hoverIdx !== null ? points[hoverIdx] : null;

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${width} ${height}`} className="h-56 w-full overflow-visible">
        <defs>
          <linearGradient id="cinovaAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#00D4FF" stopOpacity="0.38" />
            <stop offset="100%" stopColor="#0066FF" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {gridTicks.map((t) => {
          const y = padT + chartH - t * chartH;
          return (
            <g key={t}>
              <line x1={padL} y1={y} x2={width - padR} y2={y} stroke="#1B263B" strokeDasharray="4 4" />
              <text x={padL - 6} y={y + 3} textAnchor="end" fill="#8896AB" fontSize="9" fontFamily="monospace">
                {formatHoursMinutes(maxSec * t)}
              </text>
            </g>
          );
        })}

        <path d={areaPath} fill="url(#cinovaAreaGrad)" />
        <path d={linePath} fill="none" stroke="#00D4FF" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />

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
                height={chartH + 8}
                fill="transparent"
              />
              <circle
                cx={p.x}
                cy={p.y}
                r={hoverIdx === i ? 5 : p.item.seconds > 0 ? 3 : 2}
                fill={hoverIdx === i ? '#FFFFFF' : '#00D4FF'}
                stroke="#070B14"
                strokeWidth="2"
              />
              {showLabel && (
                <text
                  x={p.x}
                  y={height - 10}
                  textAnchor="middle"
                  fill={hoverIdx === i ? '#FFFFFF' : '#8896AB'}
                  fontSize="9"
                >
                  {p.item[labelKey]}
                </text>
              )}
            </g>
          );
        })}
      </svg>

      {hovered && (
        <div className="pointer-events-none absolute right-3 top-2 rounded-xl border border-[#008CFF]/60 bg-[#050B18]/95 px-3 py-1.5 text-[11px] shadow-lg">
          <p className="font-bold text-white">{hovered.item[labelKey]}</p>
          <p className="font-mono text-[#00D4FF]">
            {formatHoursMinutes(hovered.item.seconds)} · {hovered.item.sessions || 0} sessions
          </p>
        </div>
      )}
    </div>
  );
}

const getStatusPillClass = (status) => {
  switch (status) {
    case 'completed':
      return 'border-emerald-500/40 bg-[#071f17] text-emerald-300';
    case 'live':
      return 'border-[#00D4FF]/50 bg-[#0B1A33] text-[#00D4FF]';
    case 'waiting_room':
      return 'border-amber-500/45 bg-[#291b06] text-amber-200';
    case 'cancelled':
      return 'border-red-500/45 bg-[#1c090c] text-red-300';
    case 'expired':
      return 'border-orange-500/45 bg-orange-950/50 text-orange-300';
    default:
      return 'border-[#008CFF]/40 bg-[#0B1A33] text-[#7DD3FC]';
  }
};

export default function AnalyticsPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [watchTab, setWatchTab] = useState('daily'); // 'daily' | 'weekly'
  const [partyTab, setPartyTab] = useState('daily'); // 'daily' | 'weekly'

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
      <div className="mx-auto flex min-h-[60vh] max-w-7xl items-center justify-center px-4">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-[#00D4FF]" />
        <span className="text-sm text-[#B0BAC9]">Loading your Cinova analytics...</span>
      </div>
    );
  }

  const summary = data?.summary || {};
  const party = data?.partyMetrics || {};
  const calls = data?.callMetrics || {};
  const dailyWatch = data?.dailyActivity || [];
  const weeklyWatch = data?.weeklyActivity || [];
  const partyChartData = partyTab === 'daily' ? party.dailyActivity || [] : party.weeklyActivity || [];
  const maxPartyVal = Math.max(1, ...partyChartData.map((d) => Number(d.created || 0)));

  const videos = data?.videoBreakdown || [];
  const totalBreakdownSeconds = Math.max(
    1,
    videos.reduce((sum, v) => sum + Number(v.total_watch_seconds || 0), 0)
  );
  const groups = data?.groupStats || [];
  const completionRate =
    party.totalParties > 0 ? Math.round((party.completedParties / party.totalParties) * 100) : 0;

  const avgDurationDisplay =
    party.avgDurationSeconds > 0
      ? formatHoursMinutes(party.avgDurationSeconds)
      : formatHoursMinutes(summary.averageWatchSeconds);
  const avgDurationSub =
    party.avgDurationSeconds > 0 ? 'Avg. completed party' : 'Avg. watch session';

  const totalCallCount = Math.max(1, Number(calls.totalCalls || 0));
  const voiceShare = calls.totalCalls > 0 ? Math.round((calls.voiceCalls / totalCallCount) * 100) : 0;
  const videoShare = calls.totalCalls > 0 ? Math.round((calls.videoCalls / totalCallCount) * 100) : 0;

  const overviewCards = [
    {
      label: 'Total Watch Parties',
      value: String(party.totalParties || 0),
      sub: `${party.upcomingParties || 0} upcoming · ${party.liveParties || 0} live`,
      trend: party.partiesTrendPct,
      icon: Calendar,
      accent: 'from-[#008CFF]/20 to-transparent text-[#00D4FF] border-[#008CFF]/35',
    },
    {
      label: 'Completed Parties',
      value: String(party.completedParties || 0),
      sub: party.totalParties > 0 ? `${completionRate}% completion rate` : 'No parties completed yet',
      icon: CheckCircle2,
      accent: 'from-emerald-500/20 to-transparent text-emerald-300 border-emerald-500/35',
    },
    {
      label: 'Total Watching Time',
      value: formatHoursMinutes(summary.totalWatchSeconds),
      sub: `${summary.videosWatched || 0} videos (${summary.videosCompleted || 0} done)`,
      trend: summary.watchTimeTrendPct,
      icon: Clock,
      accent: 'from-cyan-500/20 to-transparent text-cyan-300 border-cyan-500/35',
    },
    {
      label: 'Total Participants',
      value: String(party.totalParticipants || 0),
      sub: `Across ${groups.length} room${groups.length === 1 ? '' : 's'}`,
      icon: Users,
      accent: 'from-purple-500/20 to-transparent text-purple-300 border-purple-500/35',
    },
    {
      label: 'Avg. Duration',
      value: avgDurationDisplay,
      sub: avgDurationSub,
      icon: Timer,
      accent: 'from-amber-500/20 to-transparent text-amber-300 border-amber-500/35',
    },
    {
      label: 'Voice Call Usage',
      value: String(calls.voiceCalls || 0),
      sub: calls.voiceCalls > 0 ? `${formatHoursMinutes(calls.voiceDurationSeconds)} total talk time` : 'No voice calls recorded yet',
      icon: Mic,
      accent: 'from-emerald-500/20 to-transparent text-emerald-300 border-emerald-500/35',
    },
    {
      label: 'Video Call Usage',
      value: String(calls.videoCalls || 0),
      sub: calls.videoCalls > 0 ? `${formatHoursMinutes(calls.videoDurationSeconds)} total call time` : 'No video calls recorded yet',
      icon: Video,
      accent: 'from-[#00B7FF]/20 to-transparent text-[#00D4FF] border-[#00B7FF]/35',
    },
    {
      label: 'Videos Watched',
      value: String(summary.videosWatched || 0),
      sub: `${summary.uploadedVideos || 0} uploaded · ${summary.youtubeVideos || 0} YouTube`,
      icon: Film,
      accent: 'from-indigo-500/20 to-transparent text-indigo-300 border-indigo-500/35',
    },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 rounded-3xl border border-[#263449] bg-gradient-to-br from-[#0B1A33] via-[#101827] to-[#070B14] p-5 sm:p-6">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#008CFF]/45 bg-[#050B18] px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-[#00D4FF]">
            <Activity className="h-3 w-3" /> Live Database Analytics
          </span>
          <h1 className="font-display mt-2 text-2xl font-extrabold text-white sm:text-3xl">
            Watch Analytics Dashboard
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-[#B0BAC9]">
            Insights from your real watch parties, synchronized playback sessions, and voice/video calls.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={refreshing}
            onClick={() => loadAnalytics(true)}
            className="btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <Link
            to="/dashboard#scheduled-parties"
            className="btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold"
          >
            <Calendar className="h-3.5 w-3.5" />
            Schedule Party
          </Link>
        </div>
      </div>

      {error && (
        <div className="rounded-2xl border border-red-500/45 bg-[#1c090c] p-4 text-sm text-red-200">
          {error}
        </div>
      )}

      {/* Overview KPI Cards */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        {overviewCards.map(({ label, value, sub, trend, icon: Icon, accent }) => (
          <div
            key={label}
            className="group relative overflow-hidden rounded-2xl border border-[#263449] bg-[#101827] p-4 transition-all duration-200 hover:-translate-y-0.5 hover:border-[#008CFF]/70 hover:bg-[#131D2D] sm:p-5"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#8896AB]">
                {label}
              </span>
              <span
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border bg-gradient-to-br ${accent}`}
              >
                <Icon className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-2.5 flex items-baseline gap-2">
              <p className="font-display text-2xl font-extrabold text-white sm:text-3xl">
                {value}
              </p>
              <TrendBadge pct={trend} />
            </div>
            <p className="mt-1 text-[11px] text-[#8896AB]">{sub}</p>
          </div>
        ))}
      </div>

      {/* Primary Charts Row: Watch Party Activity + Status Breakdown */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="rounded-3xl border border-[#263449] bg-[#101827] p-5 sm:p-6 lg:col-span-2">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display flex items-center gap-2 text-base font-bold text-white">
                <BarChart3 className="h-4 w-4 text-[#00D4FF]" />
                Watch Party Activity
              </h2>
              <p className="text-xs text-[#8896AB]">
                Watch parties created, completed, and cancelled ({partyTab === 'daily' ? 'last 14 days' : 'last 8 weeks'})
              </p>
            </div>
            <div className="inline-flex rounded-xl border border-[#263449] bg-[#050B18] p-0.5">
              {['daily', 'weekly'].map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setPartyTab(tab)}
                  className={`rounded-lg px-3 py-1 text-[11px] font-bold capitalize transition-colors ${
                    partyTab === tab ? 'bg-[#008CFF] text-white' : 'text-[#8896AB] hover:text-white'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>

          <div className="mb-3 flex flex-wrap gap-3 text-[11px] text-[#B0BAC9]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#008CFF]" /> Created
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-emerald-400" /> Completed
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-red-400" /> Cancelled
            </span>
          </div>

          {partyChartData.every((d) => !d.created && !d.completed && !d.cancelled) ? (
            <div className="flex h-48 items-center justify-center rounded-2xl border border-dashed border-[#263449] bg-[#050B18] text-xs text-[#8896AB]">
              No scheduled watch party activity in this period yet.
            </div>
          ) : (
            <div className="flex h-52 items-end gap-1.5 overflow-x-auto pb-1 sm:gap-2">
              {partyChartData.map((d, idx) => {
                const createdPct = Math.round((d.created / maxPartyVal) * 100);
                const compPct = Math.round((d.completed / maxPartyVal) * 100);
                const cancPct = Math.round((d.cancelled / maxPartyVal) * 100);
                return (
                  <div
                    key={idx}
                    title={`${d.label}: ${d.created} created, ${d.completed} completed, ${d.cancelled} cancelled`}
                    className="group flex min-w-[30px] flex-1 flex-col items-center"
                  >
                    <span className="mb-1 font-mono text-[10px] font-bold text-[#00D4FF] opacity-0 transition-opacity group-hover:opacity-100">
                      {d.created}
                    </span>
                    <div className="flex h-36 w-full items-end justify-center gap-0.5 rounded-xl bg-[#050B18] p-1">
                      <div
                        className="w-1/3 rounded-sm bg-[#008CFF] transition-all duration-300"
                        style={{ height: d.created > 0 ? `${Math.max(8, createdPct)}%` : '3%', opacity: d.created > 0 ? 1 : 0.2 }}
                      />
                      <div
                        className="w-1/3 rounded-sm bg-emerald-400 transition-all duration-300"
                        style={{ height: d.completed > 0 ? `${Math.max(8, compPct)}%` : '0%' }}
                      />
                      <div
                        className="w-1/3 rounded-sm bg-red-400 transition-all duration-300"
                        style={{ height: d.cancelled > 0 ? `${Math.max(8, cancPct)}%` : '0%' }}
                      />
                    </div>
                    <span className="mt-1.5 truncate text-[9px] font-semibold text-[#8896AB]">
                      {d.label}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="rounded-3xl border border-[#263449] bg-[#101827] p-5 sm:p-6">
          <h2 className="font-display mb-1 text-base font-bold text-white">Party Status Breakdown</h2>
          <p className="mb-4 text-xs text-[#8896AB]">Distribution across all lifecycle states</p>
          <StatusDonutChart items={party.statusBreakdown} total={party.totalParties} />
        </div>
      </div>

      {/* Watch Time Area Chart + Voice vs Video Call Usage */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="rounded-3xl border border-[#263449] bg-[#101827] p-5 sm:p-6 lg:col-span-2">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-bold text-white">Watching Time Trend</h2>
              <p className="text-xs text-[#8896AB]">
                {watchTab === 'daily' ? 'Actual playback time over last 14 days' : 'Weekly totals (last 8 weeks)'}
              </p>
            </div>
            <div className="inline-flex rounded-xl border border-[#263449] bg-[#050B18] p-0.5">
              {['daily', 'weekly'].map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setWatchTab(tab)}
                  className={`rounded-lg px-3 py-1 text-[11px] font-bold capitalize transition-colors ${
                    watchTab === tab ? 'bg-[#008CFF] text-white' : 'text-[#8896AB] hover:text-white'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>

          <WatchTimeAreaChart
            data={watchTab === 'daily' ? dailyWatch : weeklyWatch}
            labelKey={watchTab === 'daily' ? 'label' : 'week'}
          />
        </div>

        <div className="rounded-3xl border border-[#263449] bg-[#101827] p-5 sm:p-6">
          <h2 className="font-display mb-1 text-base font-bold text-white">Voice &amp; Video Calls</h2>
          <p className="mb-4 text-xs text-[#8896AB]">Real call sessions recorded in your rooms</p>

          <div className="space-y-4">
            <div className="rounded-2xl border border-[#1B263B] bg-[#050B18] p-3.5">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 font-bold text-emerald-300">
                  <Mic className="h-3.5 w-3.5" /> Voice Calls
                </span>
                <span className="font-mono font-bold text-white">
                  {calls.voiceCalls || 0} ({voiceShare}%)
                </span>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#101827]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-emerald-600 to-emerald-400 transition-all duration-500"
                  style={{ width: `${voiceShare}%` }}
                />
              </div>
              <p className="mt-1.5 text-[10px] text-[#8896AB]">
                Total duration: {formatHoursMinutes(calls.voiceDurationSeconds)}
              </p>
            </div>

            <div className="rounded-2xl border border-[#1B263B] bg-[#050B18] p-3.5">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 font-bold text-[#00D4FF]">
                  <Video className="h-3.5 w-3.5" /> Video Calls
                </span>
                <span className="font-mono font-bold text-white">
                  {calls.videoCalls || 0} ({videoShare}%)
                </span>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#101827]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#0066FF] to-[#00D4FF] transition-all duration-500"
                  style={{ width: `${videoShare}%` }}
                />
              </div>
              <p className="mt-1.5 text-[10px] text-[#8896AB]">
                Total duration: {formatHoursMinutes(calls.videoDurationSeconds)}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-center">
              <div className="rounded-xl border border-[#1B263B] bg-[#050B18] p-2.5">
                <p className="font-mono text-base font-extrabold text-white">
                  {formatHoursMinutes(calls.avgCallDurationSeconds)}
                </p>
                <p className="text-[10px] text-[#8896AB]">Avg. Call Length</p>
              </div>
              <div className="rounded-xl border border-[#1B263B] bg-[#050B18] p-2.5">
                <p className="font-mono text-base font-extrabold text-white">{calls.missedCalls || 0}</p>
                <p className="text-[10px] text-[#8896AB]">Missed Calls</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Most Watched Spotlight */}
      {summary.mostWatchedVideo && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-[#008CFF]/45 bg-gradient-to-r from-[#0B1A33] via-[#101827] to-[#1a1033] p-5">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-amber-400/45 bg-amber-500/20 text-amber-300">
              <Trophy className="h-6 w-6" />
            </div>
            <div>
              <p className="text-[10px] font-extrabold uppercase tracking-widest text-[#00D4FF]">
                Top Watched Video
              </p>
              <h2 className="font-display text-lg font-bold text-white">
                {summary.mostWatchedVideo.title}
              </h2>
              <p className="text-xs text-[#B0BAC9]">
                {summary.mostWatchedVideo.room_title} · Watched for{' '}
                <strong className="text-white">
                  {formatHoursMinutes(summary.mostWatchedVideo.total_watch_seconds)}
                </strong>
              </p>
            </div>
          </div>
          <span className="rounded-full border border-[#263449] bg-[#050B18] px-3 py-1 text-[11px] font-bold uppercase text-[#7DD3FC]">
            {summary.mostWatchedVideo.source_type}
          </span>
        </div>
      )}

      {/* Breakdown & Group Stats */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="rounded-3xl border border-[#263449] bg-[#101827] p-5 sm:p-6">
          <h2 className="font-display mb-4 flex items-center gap-2 text-base font-bold text-white">
            <Film className="h-4 w-4 text-[#00D4FF]" />
            Top Videos Breakdown
          </h2>
          {videos.length === 0 ? (
            <p className="text-xs text-[#8896AB]">No videos watched yet.</p>
          ) : (
            <div className="space-y-3">
              {videos.slice(0, 8).map((v) => {
                const share = Math.round((v.total_watch_seconds / totalBreakdownSeconds) * 100);
                return (
                  <div key={v.id} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="truncate font-semibold text-white">{v.title}</span>
                      <span className="shrink-0 font-mono text-[11px] font-bold text-[#00D4FF]">
                        {formatHoursMinutes(v.total_watch_seconds)} ({share}%)
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-[#050B18]">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#0066FF] to-[#00D4FF]"
                        style={{ width: `${Math.max(2, share)}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[10px] text-[#8896AB]">
                      <span>{v.room_title}</span>
                      <span>
                        {v.duration_seconds ? `Duration ${formatDuration(v.duration_seconds)}` : v.source_type}
                        {v.is_completed ? ' · Completed' : ''}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="rounded-3xl border border-[#263449] bg-[#101827] p-5 sm:p-6">
          <h2 className="font-display mb-4 flex items-center gap-2 text-base font-bold text-white">
            <Users className="h-4 w-4 text-[#00D4FF]" />
            Room &amp; Group Activity
          </h2>
          {groups.length === 0 ? (
            <p className="text-xs text-[#8896AB]">Join or create a room to track group analytics.</p>
          ) : (
            <div className="space-y-2.5">
              {groups.map((g) => (
                <Link
                  key={g.room_id}
                  to={`/room/${g.room_id}`}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-[#263449] bg-[#050B18] px-3.5 py-2.5 transition-colors hover:border-[#008CFF]"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-white">{g.room_title}</p>
                    <p className="mt-0.5 text-[10px] text-[#8896AB]">
                      {g.member_count} members · {g.videos_watched} videos · {g.visibility}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-full border border-[#008CFF]/40 bg-[#0B1A33] px-2.5 py-1 font-mono text-[11px] font-bold text-[#00D4FF]">
                    {formatHoursMinutes(g.total_watch_seconds)}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Recent Scheduled Watch Parties Table */}
      <div className="rounded-3xl border border-[#263449] bg-[#101827] p-5 sm:p-6">
        <div className="mb-4 flex items-center justify-between gap-2">
          <h2 className="font-display flex items-center gap-2 text-base font-bold text-white">
            <Calendar className="h-4 w-4 text-[#00D4FF]" />
            Recent Watch Parties
          </h2>
          <Link to="/dashboard#scheduled-parties" className="text-xs font-semibold text-[#00D4FF] hover:underline">
            Manage All
          </Link>
        </div>

        {(party.recentParties || []).length === 0 ? (
          <p className="text-xs text-[#8896AB]">No scheduled watch parties yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[540px] text-left text-xs">
              <thead>
                <tr className="border-b border-[#1B263B] text-[10px] uppercase tracking-wider text-[#8896AB]">
                  <th className="pb-2.5 font-bold">Party</th>
                  <th className="pb-2.5 font-bold">Host</th>
                  <th className="pb-2.5 font-bold">Scheduled For</th>
                  <th className="pb-2.5 font-bold">Participants</th>
                  <th className="pb-2.5 text-right font-bold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1B263B]">
                {party.recentParties.map((p) => (
                  <tr key={p.id} className="hover:bg-[#050B18]/60">
                    <td className="py-3 pr-3">
                      <p className="font-bold text-white">{p.title}</p>
                      {p.video_title && (
                        <p className="text-[11px] text-[#8896AB]">{p.video_title}</p>
                      )}
                    </td>
                    <td className="py-3 pr-3 text-[#B0BAC9]">{p.host_name}</td>
                    <td className="py-3 pr-3 font-mono text-[11px] text-[#B0BAC9]">
                      {new Date(p.scheduled_at_ms).toLocaleString(undefined, {
                        month: 'short',
                        day: 'numeric',
                        hour: 'numeric',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="py-3 pr-3 font-mono text-[#B0BAC9]">
                      {p.participants}/{p.max_participants}
                    </td>
                    <td className="py-3 text-right">
                      <span
                        className={`inline-block rounded-full border px-2.5 py-0.5 text-[10px] font-bold capitalize ${getStatusPillClass(p.status)}`}
                      >
                        {String(p.status).replace('_', ' ')}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
