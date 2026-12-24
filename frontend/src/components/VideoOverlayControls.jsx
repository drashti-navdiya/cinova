import { FastForward, Pause, Play, Rewind } from 'lucide-react';

/**
 * YouTube-style overlay displayed over the video screen:
 * - Animated -10s (left) and +10s (right) skip badges on double-tap
 * - Center Play / Pause button
 */
export default function VideoOverlayControls({
  isPlaying,
  controlsVisible,
  skipFeedback,
  onTogglePlay,
  disabled = false,
}) {
  return (
    <>
      {/* Left -10s Double-Tap Animation */}
      {skipFeedback?.direction === 'left' && (
        <div
          key={`skip-l-${skipFeedback.key}`}
          className="pointer-events-none absolute inset-y-0 left-0 z-10 flex w-[42%] items-center justify-center rounded-r-full bg-black/60"
        >
          <div className="animate-scale-pop flex flex-col items-center gap-1.5 rounded-full border border-cinova-border bg-cinova-card px-5 py-3 text-[#F5F3EE]">
            <Rewind className="h-6 w-6 fill-current text-cinova-gold" />
            <span className="font-display text-xs font-bold tracking-wider text-[#F5F3EE]">
              -{skipFeedback.seconds}s
            </span>
          </div>
        </div>
      )}

      {/* Right +10s Double-Tap Animation */}
      {skipFeedback?.direction === 'right' && (
        <div
          key={`skip-r-${skipFeedback.key}`}
          className="pointer-events-none absolute inset-y-0 right-0 z-10 flex w-[42%] items-center justify-center rounded-l-full bg-black/60"
        >
          <div className="animate-scale-pop flex flex-col items-center gap-1.5 rounded-full border border-cinova-border bg-cinova-card px-5 py-3 text-[#F5F3EE]">
            <FastForward className="h-6 w-6 fill-current text-cinova-gold" />
            <span className="font-display text-xs font-bold tracking-wider text-[#F5F3EE]">
              +{skipFeedback.seconds}s
            </span>
          </div>
        </div>
      )}

      {/* Center Play / Pause Button */}
      {!disabled && (
        <div
          className={`pointer-events-none absolute inset-0 z-10 flex items-center justify-center transition-opacity duration-300 ${
            controlsVisible || !isPlaying ? 'opacity-100' : 'opacity-0'
          }`}
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onTogglePlay();
            }}
            aria-label={isPlaying ? 'Pause video' : 'Play video'}
            className="pointer-events-auto flex h-12 w-12 items-center justify-center rounded-full border border-cinova-border bg-cinova-card text-cinova-on-gold transition-colors duration-150 hover:border-cinova-gold hover:bg-cinova-gold sm:h-16 sm:w-16"
          >
            {isPlaying ? (
              <Pause className="h-5 w-5 fill-current text-[#F5F3EE] sm:h-7 sm:w-7" />
            ) : (
              <Play className="ml-0.5 h-5 w-5 fill-current text-[#F5F3EE] sm:ml-1 sm:h-7 sm:w-7" />
            )}
          </button>
        </div>
      )}
    </>
  );
}
