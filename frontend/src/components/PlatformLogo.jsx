import { useId } from 'react';

export default function PlatformLogo({ platformId, compact = false }) {
  const uid = useId().replace(/:/g, '');
  const wrapClass = compact ? 'h-7' : 'h-10';

  switch (platformId) {
    case 'youtube':
      return (
        <div className={`inline-flex items-center gap-2 ${wrapClass}`}>
          <svg viewBox="0 0 36 26" className={compact ? 'h-5 w-7' : 'h-7 w-10'} aria-hidden="true">
            <rect width="36" height="26" rx="7" fill="#FF0000" />
            <polygon points="15,8 24,13 15,18" fill="#FFFFFF" />
          </svg>
          <span className={`font-display font-bold tracking-tight text-cinova-text ${compact ? 'text-sm' : 'text-base'}`}>
            YouTube
          </span>
        </div>
      );

    case 'jiohotstar':
      return (
        <div className={`inline-flex items-center gap-2 ${wrapClass}`}>
          <svg viewBox="0 0 32 32" className={compact ? 'h-6 w-6' : 'h-8 w-8'} aria-hidden="true">
            <defs>
              <linearGradient id={`jiohotstar-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#0B5CFF" />
                <stop offset="52%" stopColor="#8B2CF5" />
                <stop offset="100%" stopColor="#FF1E8A" />
              </linearGradient>
            </defs>
            <rect width="32" height="32" rx="9" fill={`url(#jiohotstar-${uid})`} />
            <path
              d="M16 6.2l2.3 6.3 6.7.2-5.3 4.1 1.9 6.5-5.6-3.8-5.6 3.8 1.9-6.5-5.3-4.1 6.7-.2z"
              fill="#FFFFFF"
            />
          </svg>
          <span className={`font-display font-bold tracking-tight text-cinova-text ${compact ? 'text-xs' : 'text-sm'}`}>
            Jio<span className="text-cinova-gold">Hotstar</span>
          </span>
        </div>
      );

    case 'primevideo':
      return (
        <div className={`inline-flex items-center gap-2 ${wrapClass}`}>
          <svg viewBox="0 0 36 32" className={compact ? 'h-5 w-6' : 'h-7 w-8'} aria-hidden="true">
            <rect width="36" height="32" rx="8" fill="#00A8E1" fillOpacity="0.16" stroke="#00A8E1" strokeWidth="1.5" />
            <path d="M9 19c5.2 4.3 12.8 4.3 18 0" stroke="#00A8E1" strokeWidth="2.6" strokeLinecap="round" fill="none" />
            <path d="M24.5 16.5l3.2 2.4-1.6 3.4" stroke="#00A8E1" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
            <polygon points="15,9 23,13 15,17" fill="#FFFFFF" />
          </svg>
          <div className="flex flex-col leading-none text-left">
            <span className={`font-display font-bold text-[#00A8E1] ${compact ? 'text-xs' : 'text-sm'}`}>
              prime video
            </span>
          </div>
        </div>
      );

    case 'disneyplus':
      return (
        <div className={`inline-flex items-center gap-2 ${wrapClass}`}>
          <svg viewBox="0 0 34 32" className={compact ? 'h-5 w-6' : 'h-7 w-8'} aria-hidden="true">
            <defs>
              <linearGradient id={`disney-${uid}`} x1="0%" y1="100%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#113CCF" />
                <stop offset="100%" stopColor="#00D4FF" />
              </linearGradient>
            </defs>
            <rect width="34" height="32" rx="8" fill={`url(#disney-${uid})`} />
            <path d="M6 19c5-7 15-8 22-3" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" fill="none" />
            <path d="M22 10v8M18 14h8" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" />
          </svg>
          <span className={`font-display font-bold tracking-tight text-cinova-text ${compact ? 'text-xs' : 'text-sm'}`}>
            Disney<span className="text-cinova-gold">+</span>
          </span>
        </div>
      );

    case 'sonyliv':
      return (
        <div className={`inline-flex items-center gap-2 ${wrapClass}`}>
          <svg viewBox="0 0 32 32" className={compact ? 'h-6 w-6' : 'h-8 w-8'} aria-hidden="true">
            <defs>
              <linearGradient id={`sonyliv-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#FF7A00" />
                <stop offset="50%" stopColor="#E11D48" />
                <stop offset="100%" stopColor="#2563EB" />
              </linearGradient>
            </defs>
            <rect width="32" height="32" rx="9" fill={`url(#sonyliv-${uid})`} />
            <polygon points="12,9 24,16 12,23" fill="#FFFFFF" />
          </svg>
          <span className={`font-display font-bold tracking-tight text-cinova-text ${compact ? 'text-xs' : 'text-sm'}`}>
            Sony<span className="text-cinova-secondary-text">LIV</span>
          </span>
        </div>
      );

    case 'zee5':
      return (
        <div className={`inline-flex items-center gap-2 ${wrapClass}`}>
          <svg viewBox="0 0 32 32" className={compact ? 'h-6 w-6' : 'h-8 w-8'} aria-hidden="true">
            <defs>
              <linearGradient id={`zee5-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#6d28d9" />
                <stop offset="100%" stopColor="#a78bfa" />
              </linearGradient>
            </defs>
            <circle cx="16" cy="16" r="14" fill="#000000" stroke={`url(#zee5-${uid})`} strokeWidth="2.5" />
            <text
              x="16"
              y="21"
              textAnchor="middle"
              fill="#FFFFFF"
              fontSize="14"
              fontWeight="800"
              fontFamily="sans-serif"
            >
              5
            </text>
          </svg>
          <span className={`font-display font-extrabold tracking-wide text-cinova-text ${compact ? 'text-xs' : 'text-sm'}`}>
            ZEE<span className="text-cinova-gold">5</span>
          </span>
        </div>
      );

    default:
      return <span className="font-display text-sm font-bold text-cinova-text">{platformId}</span>;
  }
}
