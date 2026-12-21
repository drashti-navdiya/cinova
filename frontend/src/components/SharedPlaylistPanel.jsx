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
    <div className="space-y-3">
      {/* Header & 5-Video Capacity Bar */}
      <div className="rounded-2xl border border-[#263449] bg-[#050B18] p-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ListVideo className="h-4 w-4 text-[#00D4FF]" />
            <span className="text-xs font-bold text-white">Group Playlist</span>
          </div>
          <span
            className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold ${
              limitReached
                ? 'border-amber-500/50 bg-amber-500/15 text-amber-200'
                : 'border-[#263449] bg-[#131D2D] text-[#00D4FF]'
            }`}
          >
            {count}/{maxVideos} videos
          </span>
        </div>

        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#131D2D]">
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              limitReached
                ? 'bg-gradient-to-r from-amber-500 to-orange-400'
                : 'bg-gradient-to-r from-[#0066FF] via-[#008CFF] to-[#00D4FF]'
            }`}
            style={{ width: `${Math.min(100, (count / maxVideos) * 100)}%` }}
          />
        </div>

        <div className="mt-2.5 flex items-center justify-between gap-2">
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-[#B0BAC9]">
            <input
              type="checkbox"
              checked={autoPlayNext}
              onChange={(e) => onToggleAutoPlay?.(e.target.checked)}
              className="accent-[#008CFF]"
            />
            Auto-play next video in order
          </label>
          {upNextVideo && !playlistCompleted && (
            <span className="truncate text-[10px] text-[#00D4FF]">
              Up next: #{upNextVideo.playlist_order}
            </span>
          )}
        </div>
      </div>

      {/* Playlist Completed Message */}
      {playlistCompleted && count > 0 && (
        <div className="animate-scale-pop flex items-start gap-2.5 rounded-2xl border border-emerald-500/45 bg-[#071f17] p-3 text-xs text-emerald-200">
          <PartyPopper className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
          <div>
            <p className="font-bold text-white">Playlist Completed!</p>
            <p className="mt-0.5 text-[11px] text-emerald-200/90">
              All {count} videos have finished playing. Select any video below to watch again or upload a new one.
            </p>
          </div>
        </div>
      )}

      {/* Limit Reached Friendly Message */}
      {limitReached && (
        <div className="rounded-xl border border-amber-500/40 bg-[#1f1606] px-3 py-2 text-[11px] text-amber-200">
          Maximum group limit of <strong>{maxVideos} videos</strong> reached. Remove an existing video to upload a replacement.
        </div>
      )}

      {/* Video Cards */}
      {count === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#263449] bg-[#050B18] p-5 text-center">
          <Film className="mx-auto h-6 w-6 text-[#8896AB]" />
          <p className="mt-2 text-xs font-semibold text-white">No uploaded videos yet</p>
          <p className="mt-1 text-[11px] text-[#8896AB]">
            Upload up to {maxVideos} shared videos to watch together and auto-play in order.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {videos.map((v, idx) => {
            const isPlayingThis = Number(currentVideoId) === Number(v.id);
            const isUpNext = upNextVideo && Number(upNextVideo.id) === Number(v.id);
            const thumb = resolveThumb(v.thumbnail_url);
            const allowDelete = canDeleteVideo ? canDeleteVideo(v) : canManage;

            return (
              <div
                key={v.id}
                className={`group flex gap-2.5 rounded-2xl border p-2.5 transition-all ${
                  isPlayingThis
                    ? 'border-[#00D4FF] bg-[#0B1A33]'
                    : 'border-[#263449] bg-[#101827] hover:border-[#008CFF]'
                }`}
              >
                {/* Sequence badge + Thumbnail */}
                <button
                  type="button"
                  onClick={() => onSelectVideo?.(v.id)}
                  className="relative h-14 w-24 shrink-0 overflow-hidden rounded-xl border border-[#263449] bg-[#050B18]"
                  title="Play this video for everyone"
                >
                  {thumb ? (
                    <img src={thumb} alt={v.title} loading="lazy" decoding="async" className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#0B1A33] to-[#131D2D] text-[#00B7FF]">
                      <Film className="h-5 w-5" />
                    </div>
                  )}
                  <span className="absolute left-1 top-1 rounded-md bg-black/80 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#00D4FF]">
                    #{idx + 1}
                  </span>
                  {v.duration_seconds ? (
                    <span className="absolute bottom-1 right-1 rounded bg-black/80 px-1 py-0.5 font-mono text-[9px] font-semibold text-white">
                      {formatDuration(v.duration_seconds)}
                    </span>
                  ) : null}
                  {isPlayingThis && (
                    <span className="absolute inset-0 flex items-center justify-center bg-black/35">
                      <Play className="h-4 w-4 fill-white text-white" />
                    </span>
                  )}
                </button>

                {/* Metadata + Actions */}
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-1.5">
                    <button
                      type="button"
                      onClick={() => onSelectVideo?.(v.id)}
                      className="min-w-0 text-left"
                    >
                      <p className="truncate text-xs font-bold text-white group-hover:text-[#00D4FF]">
                        {v.title}
                      </p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-[#8896AB]">
                        <span>by {v.uploader_name}</span>
                        <span>·</span>
                        <span>{formatFileSize(v.file_size)}</span>
                      </div>
                    </button>
                  </div>

                  <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1">
                      {isPlayingThis ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-[#00D4FF]/50 bg-[#008CFF]/20 px-2 py-0.5 text-[9px] font-bold text-[#00D4FF]">
                          <CheckCircle2 className="h-2.5 w-2.5" /> Playing
                        </span>
                      ) : isUpNext ? (
                        <span className="rounded-full border border-purple-500/40 bg-purple-500/15 px-2 py-0.5 text-[9px] font-bold text-purple-200">
                          Up Next
                        </span>
                      ) : null}
                    </div>

                    <div className="flex items-center gap-1">
                      {canManage && videos.length > 1 && (
                        <>
                          <select
                            value={idx + 1}
                            onChange={(e) => assignPosition(idx, Number(e.target.value))}
                            title="Assign playlist number"
                            className="rounded-md border border-[#263449] bg-[#050B18] px-1 py-0.5 font-mono text-[10px] font-bold text-[#00D4FF]"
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
                            className="rounded-md border border-[#263449] bg-[#050B18] p-1 text-[#B0BAC9] hover:border-[#008CFF] hover:text-white disabled:opacity-30"
                          >
                            <ArrowUp className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === videos.length - 1}
                            onClick={() => moveVideo(idx, 1)}
                            title="Move down"
                            className="rounded-md border border-[#263449] bg-[#050B18] p-1 text-[#B0BAC9] hover:border-[#008CFF] hover:text-white disabled:opacity-30"
                          >
                            <ArrowDown className="h-3 w-3" />
                          </button>
                        </>
                      )}
                      {allowDelete && (
                        <button
                          type="button"
                          onClick={() => onDeleteVideo?.(v)}
                          title="Remove video to free slot"
                          className="rounded-md border border-[#263449] bg-[#050B18] p-1 text-[#8896AB] hover:border-red-500/50 hover:bg-[#1f0a0c] hover:text-red-300"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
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
