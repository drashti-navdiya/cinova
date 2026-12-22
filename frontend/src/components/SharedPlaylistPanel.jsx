import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Film,
  ListVideo,
  PartyPopper,
  Play,
  Trash2,
} from 'lucide-react';
import { formatDuration, formatFileSize } from '../utils/format';
import { API_BASE } from '../services/api';

export default function SharedPlaylistPanel({
  videos = [],
  maxVideos = 5,
  currentVideoId = null,
  autoPlayNext = true,
  playlistCompleted = false,
  canManage = false,
  canDeleteVideo,
  onSelectVideo,
  onReorder,
  onToggleAutoPlay,
  onDeleteVideo,
}) {
  const count = videos.length;
  const limitReached = count >= maxVideos;
  const currentIdx = videos.findIndex((v) => Number(v.id) === Number(currentVideoId));
  const upNextVideo = currentIdx >= 0 && currentIdx + 1 < videos.length ? videos[currentIdx + 1] : null;

  const moveVideo = (idx, dir) => {
    const target = idx + dir;
    if (target < 0 || target >= videos.length) return;
    const next = [...videos];
    const [item] = next.splice(idx, 1);
    next.splice(target, 0, item);
    onReorder?.(next.map((v) => v.id));
  };

  const assignPosition = (idx, newPosOneBased) => {
    const target = Math.max(0, Math.min(videos.length - 1, Number(newPosOneBased) - 1));
    if (target === idx) return;
    const next = [...videos];
    const [item] = next.splice(idx, 1);
    next.splice(target, 0, item);
    onReorder?.(next.map((v) => v.id));
  };

  const resolveThumb = (thumbUrl) => {
    if (!thumbUrl) return null;
    if (/^(https?:|data:)/i.test(thumbUrl)) return thumbUrl;
    return `${API_BASE}${thumbUrl}`;
  };

  return (
    <div className="min-w-0 w-full space-y-3">
      {/* Header & Capacity Bar */}
      <div className="min-w-0 rounded-2xl border border-[#263449] bg-[#050B18] p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <ListVideo className="h-4 w-4 shrink-0 text-[#00D4FF]" />
            <span className="text-xs font-bold text-white">Group Playlist</span>
          </div>
          <span
            className={`shrink-0 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold ${
              limitReached
                ? 'border-amber-500/50 bg-amber-500/15 text-amber-200'
                : 'border-[#263449] bg-[#131D2D] text-[#00D4FF]'
            }`}
          >
            {count}/{maxVideos} videos
          </span>
        </div>

        <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-[#131D2D]">
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              limitReached
                ? 'bg-gradient-to-r from-amber-500 to-orange-400'
                : 'bg-gradient-to-r from-[#0066FF] via-[#008CFF] to-[#00D4FF]'
            }`}
            style={{ width: `${Math.min(100, (count / maxVideos) * 100)}%` }}
          />
        </div>

        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
          <label className="inline-flex min-h-[32px] cursor-pointer items-center gap-2 text-[11px] font-semibold text-[#B0BAC9]">
            <input
              type="checkbox"
              checked={autoPlayNext}
              onChange={(e) => onToggleAutoPlay?.(e.target.checked)}
              className="h-4 w-4 shrink-0 accent-[#008CFF]"
            />
            <span>Auto-play next video in order</span>
          </label>
          {upNextVideo && !playlistCompleted && (
            <span className="shrink-0 font-mono text-[10px] font-semibold text-[#00D4FF]">
              Up next: #{upNextVideo.playlist_order}
            </span>
          )}
        </div>
      </div>

      {/* Playlist Completed Message */}
      {playlistCompleted && count > 0 && (
        <div className="animate-scale-pop flex items-start gap-2.5 rounded-2xl border border-emerald-500/45 bg-[#071f17] p-3 text-xs text-emerald-200">
          <PartyPopper className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
          <div className="min-w-0">
            <p className="font-bold text-white">Playlist Completed!</p>
            <p className="mt-0.5 text-[11px] text-emerald-200/90">
              All {count} videos have finished playing. Select any video below to watch again or upload a new one.
            </p>
          </div>
        </div>
      )}

      {/* Limit Reached Message */}
      {limitReached && (
        <div className="rounded-xl border border-amber-500/40 bg-[#1f1606] px-3 py-2.5 text-[11px] text-amber-200">
          Maximum group limit of <strong>{maxVideos} videos</strong> reached. Remove an existing video to upload a replacement.
        </div>
      )}

      {/* Video Cards — Vertical stack on mobile, balanced row on tablet/desktop */}
      {count === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#263449] bg-[#050B18] p-5 text-center">
          <Film className="mx-auto h-6 w-6 text-[#8896AB]" />
          <p className="mt-2 text-xs font-semibold text-white">No uploaded videos yet</p>
          <p className="mt-1 text-[11px] text-[#8896AB]">
            Upload up to {maxVideos} shared videos to watch together and auto-play in order.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {videos.map((v, idx) => {
            const isPlayingThis = Number(currentVideoId) === Number(v.id);
            const isUpNext = upNextVideo && Number(upNextVideo.id) === Number(v.id);
            const thumb = resolveThumb(v.thumbnail_url);
            const allowDelete = canDeleteVideo ? canDeleteVideo(v) : canManage;

            return (
              <div
                key={v.id}
                className={`group flex min-w-0 flex-col gap-3 overflow-hidden rounded-2xl border p-3 transition-all ${
                  isPlayingThis
                    ? 'border-[#00D4FF] bg-[#0B1A33]'
                    : 'border-[#263449] bg-[#101827] hover:border-[#008CFF]'
                }`}
              >
                {/* Top Content: Vertical on mobile (<sm), Side-by-side on sm+ */}
                <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-start">
                  {/* Thumbnail with order badge & duration */}
                  <button
                    type="button"
                    onClick={() => onSelectVideo?.(v.id)}
                    className="relative aspect-video max-h-40 w-full shrink-0 overflow-hidden rounded-xl border border-[#263449] bg-[#050B18] sm:h-[68px] sm:w-[116px] sm:max-h-none"
                    title={`Play "${v.title}" for everyone`}
                  >
                    {thumb ? (
                      <img
                        src={thumb}
                        alt={v.title}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#0B1A33] to-[#131D2D] text-[#00B7FF]">
                        <Film className="h-5 w-5" />
                      </div>
                    )}
                    <span className="absolute left-1.5 top-1.5 rounded-md bg-black/80 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#00D4FF]">
                      #{idx + 1}
                    </span>
                    {v.duration_seconds ? (
                      <span className="absolute bottom-1.5 right-1.5 rounded bg-black/80 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white">
                        {formatDuration(v.duration_seconds)}
                      </span>
                    ) : null}
                    {isPlayingThis && (
                      <span className="absolute inset-0 flex items-center justify-center bg-black/40">
                        <Play className="h-5 w-5 fill-white text-white" />
                      </span>
                    )}
                  </button>

                  {/* Title & Upload Info */}
                  <button
                    type="button"
                    onClick={() => onSelectVideo?.(v.id)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <p
                      title={v.title}
                      className="line-clamp-2 break-words text-sm font-bold leading-snug text-white [overflow-wrap:anywhere] group-hover:text-[#00D4FF] sm:text-xs"
                    >
                      {v.title}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#8896AB]">
                      <span className="max-w-full break-words [overflow-wrap:anywhere]">
                        by {v.uploader_name}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="shrink-0">{formatFileSize(v.file_size)}</span>
                    </div>
                  </button>
                </div>

                {/* Dedicated Responsive Action Bar (never squeezes titles or overflows) */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#1B263B] pt-2.5">
                  <div className="flex items-center gap-1.5">
                    {isPlayingThis ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-[#00D4FF]/50 bg-[#008CFF]/20 px-2.5 py-1 text-[10px] font-bold text-[#00D4FF]">
                        <CheckCircle2 className="h-3 w-3 shrink-0" />
                        Playing
                      </span>
                    ) : isUpNext ? (
                      <span className="rounded-full border border-purple-500/40 bg-purple-500/15 px-2.5 py-1 text-[10px] font-bold text-purple-200">
                        Up Next
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onSelectVideo?.(v.id)}
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#263449] bg-[#050B18] px-2.5 py-1 text-[11px] font-semibold text-[#B0BAC9] transition-colors hover:border-[#008CFF] hover:text-white"
                      >
                        <Play className="h-3 w-3 shrink-0" />
                        Play
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    {canManage && videos.length > 1 && (
                      <>
                        <select
                          aria-label={`Playlist position for ${v.title}`}
                          value={idx + 1}
                          onChange={(e) => assignPosition(idx, Number(e.target.value))}
                          title="Assign playlist number"
                          className="min-h-[36px] rounded-lg border border-[#263449] bg-[#050B18] px-2 py-1 font-mono text-xs font-bold text-[#00D4FF] sm:min-h-[32px] sm:text-[11px]"
                        >
                          {videos.map((_, n) => (
                            <option key={n + 1} value={n + 1}>
                              #{n + 1}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveVideo(idx, -1)}
                          title="Move up"
                          aria-label={`Move ${v.title} up`}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#263449] bg-[#050B18] text-[#B0BAC9] transition-colors hover:border-[#008CFF] hover:text-white disabled:opacity-30 sm:h-8 sm:w-8"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === videos.length - 1}
                          onClick={() => moveVideo(idx, 1)}
                          title="Move down"
                          aria-label={`Move ${v.title} down`}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#263449] bg-[#050B18] text-[#B0BAC9] transition-colors hover:border-[#008CFF] hover:text-white disabled:opacity-30 sm:h-8 sm:w-8"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                      </>
                    )}
                    {allowDelete && (
                      <button
                        type="button"
                        onClick={() => onDeleteVideo?.(v)}
                        title="Remove video to free slot"
                        aria-label={`Remove ${v.title}`}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#263449] bg-[#050B18] text-[#8896AB] transition-colors hover:border-red-500/50 hover:bg-[#1f0a0c] hover:text-red-300 sm:h-8 sm:w-8"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
