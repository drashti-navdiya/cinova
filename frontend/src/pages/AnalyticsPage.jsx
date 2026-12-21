import { useEffect, useState } from 'react';
import {
  Activity,
  BarChart2,
  Clock,
  Film,
  Loader2,
  Trophy,
  Users,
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

export default function AnalyticsPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [chartTab, setChartTab] = useState('daily'); // 'daily' | 'weekly'

  useEffect(() => {
    api
      .get('/analytics/me')
      .then((res) => setData(res.data))
      .catch((err) => setError(err.response?.data?.message || 'Failed to load analytics.'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="mx-auto flex min-h-[60vh] max-w-7xl items-center justify-center px-4">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-[#00D4FF]" />
        <span className="text-sm text-[#B0BAC9]">Loading your viewing analytics...</span>
      </div>
    );
  }

  const summary = data?.summary || {};
  const daily = data?.dailyActivity || [];
  const weekly = data?.weeklyActivity || [];
  const chartData = chartTab === 'daily' ? daily : weekly;
  const maxSeconds = Math.max(60, ...chartData.map((d) => Number(d.seconds || 0)));
  const videos = data?.videoBreakdown || [];
  const totalBreakdownSeconds = Math.max(
    1,
    videos.reduce((sum, v) => sum + Number(v.total_watch_seconds || 0), 0)
  );
  const groups = data?.groupStats || [];

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#008CFF]/45 bg-[#0B1A33] px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-[#00D4FF]">
            <Activity className="h-3 w-3" /> Real Playback Tracking
          </span>
          <h1 className="font-display mt-2 text-2xl font-extrabold text-white sm:text-3xl">
            Watch Analytics Dashboard
          </h1>
          <p className="mt-1 text-sm text-[#B0BAC9]">
            Actual video playback time persisted across all your sessions and rooms.
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-2xl border border-red-500/45 bg-[#1c090c] p-4 text-sm text-red-200">
          {error}
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        {[
          {
            label: 'Total Watch Time',
            value: formatHoursMinutes(summary.totalWatchSeconds),
            sub: `${summary.videosCompleted || 0} completed`,
            icon: Clock,
            color: 'text-[#00D4FF]',
          },
          {
            label: 'Videos Watched',
            value: String(summary.videosWatched || 0),
            sub: 'Uploaded & YouTube',
            icon: Film,
            color: 'text-purple-300',
          },
          {
            label: 'Watch Sessions',
            value: String(summary.totalSessions || 0),
            sub: 'Synced playback sessions',
            icon: BarChart2,
            color: 'text-emerald-300',
          },
          {
            label: 'Avg. Session',
            value: formatHoursMinutes(summary.averageWatchSeconds),
            sub: 'Actual viewing duration',
            icon: Activity,
            color: 'text-amber-300',
          },
        ].map(({ label, value, sub, icon: Icon, color }) => (
          <div
            key={label}
            className="rounded-2xl border border-[#263449] bg-[#101827] p-4 sm:p-5"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#8896AB]">
                {label}
              </span>
              <Icon className={`h-4 w-4 ${color}`} />
            </div>
            <p className="font-display mt-2 text-2xl font-extrabold text-white sm:text-3xl">
              {value}
            </p>
            <p className="mt-1 text-[11px] text-[#8896AB]">{sub}</p>
          </div>
        ))}
      </div>

      {/* Most Watched Spotlight */}
      {summary.mostWatchedVideo && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-[#008CFF]/45 bg-gradient-to-r from-[#0B1A33] via-[#101827] to-[#1a1033] p-5">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-amber-400/45 bg-amber-500/20 text-amber-300">
              <Trophy className="h-6 w-6" />
            </div>
            <div>
              <p className="text-[10px] font-extrabold uppercase tracking-widest text-[#00D4FF]">
                Most-Watched Video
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
        </div>
      )}

      {/* Activity Chart */}
      <div className="rounded-3xl border border-[#263449] bg-[#101827] p-5 sm:p-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold text-white">Watch Activity</h2>
            <p className="text-xs text-[#8896AB]">
              {chartTab === 'daily' ? 'Last 14 days' : 'Weekly summary (last 8 weeks)'}
            </p>
          </div>
          <div className="inline-flex rounded-xl border border-[#263449] bg-[#050B18] p-0.5">
            {['daily', 'weekly'].map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setChartTab(tab)}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold capitalize transition-colors ${
                  chartTab === tab
                    ? 'bg-[#008CFF] text-white'
                    : 'text-[#8896AB] hover:text-white'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        {chartData.length === 0 ? (
          <div className="flex h-44 items-center justify-center rounded-2xl border border-dashed border-[#263449] bg-[#050B18] text-xs text-[#8896AB]">
            Play any video in a room to start recording daily &amp; weekly watch analytics!
          </div>
        ) : (
          <div className="flex h-52 items-end gap-1.5 overflow-x-auto pb-2 sm:gap-2.5">
            {chartData.map((d, i) => {
              const pct = Math.max(4, Math.round((Number(d.seconds || 0) / maxSeconds) * 100));
              const label = chartTab === 'daily' ? d.label : d.week;
              return (
                <div key={i} className="group flex min-w-[28px] flex-1 flex-col items-center">
                  <span className="mb-1 text-[10px] font-bold text-[#00D4FF] opacity-0 transition-opacity group-hover:opacity-100">
                    {formatHoursMinutes(d.seconds)}
                  </span>
                  <div className="flex h-36 w-full items-end rounded-xl bg-[#050B18] p-1">
                    <div
                      className="w-full rounded-lg bg-gradient-to-t from-[#0066FF] via-[#008CFF] to-[#00D4FF] transition-all duration-500"
                      style={{ height: `${d.seconds > 0 ? pct : 3}%`, opacity: d.seconds > 0 ? 1 : 0.25 }}
                      title={`${label}: ${formatHoursMinutes(d.seconds)}`}
                    />
                  </div>
                  <span className="mt-2 truncate text-[9px] font-semibold text-[#8896AB]">
                    {label}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Breakdown & Group Stats */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Video-wise Watch Distribution */}
        <div className="rounded-3xl border border-[#263449] bg-[#101827] p-5">
          <h2 className="font-display mb-4 flex items-center gap-2 text-base font-bold text-white">
            <Film className="h-4 w-4 text-[#00D4FF]" />
            Video-Wise Viewing History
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

        {/* Group-Wise Watch Statistics */}
        <div className="rounded-3xl border border-[#263449] bg-[#101827] p-5">
          <h2 className="font-display mb-4 flex items-center gap-2 text-base font-bold text-white">
            <Users className="h-4 w-4 text-[#00D4FF]" />
            Group-Wise Statistics
          </h2>
          {groups.length === 0 ? (
            <p className="text-xs text-[#8896AB]">Join or create a room to track group analytics.</p>
          ) : (
            <div className="space-y-2.5">
              {groups.map((g) => (
                <div
                  key={g.room_id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-[#263449] bg-[#050B18] px-3.5 py-2.5"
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
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
