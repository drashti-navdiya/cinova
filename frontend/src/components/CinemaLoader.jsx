import { CINEMA_IMAGES } from '../assets/images';

export default function CinemaLoader({
  label = 'Loading CINOVA...',
  minHeight = 'min-h-[70vh]',
}) {
  return (
    <div className={`flex ${minHeight} items-center justify-center px-4`}>
      <div className="surface-card animate-scale-pop flex flex-col items-center gap-5 rounded-2xl px-10 py-9 text-center">
        <div className="relative flex h-20 w-20 items-center justify-center">
          <svg
            viewBox="0 0 80 80"
            className="animate-reel-spin absolute inset-0 h-full w-full"
            fill="none"
          >
            <circle
              cx="40"
              cy="40"
              r="36"
              stroke="var(--cinova-border)"
              strokeWidth="2"
            />
            <circle
              cx="40"
              cy="40"
              r="36"
              stroke="var(--cinova-gold)"
              strokeWidth="2"
              strokeDasharray="60 170"
              strokeLinecap="round"
            />
          </svg>

          <span className="relative flex h-13 w-13 items-center justify-center rounded-full border border-cinova-border bg-[#141414]">
            <img
              src={CINEMA_IMAGES.cinovaLogo}
              alt="CINOVA"
              className="h-11 w-11 rounded-full object-contain"
            />
          </span>
        </div>

        <div className="space-y-1">
          <p className="font-display text-sm font-semibold tracking-wide text-cinova-text">
            {label}
          </p>
          <p className="text-xs text-cinova-secondary-text">Preparing synchronized screening</p>
        </div>
      </div>
    </div>
  );
}
