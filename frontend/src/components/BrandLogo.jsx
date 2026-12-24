import { CINEMA_IMAGES } from '../assets/images';

export default function BrandLogo({
  size = 'md',
  showWordmark = true,
  showTagline = false,
}) {
  const sizes = {
    sm: { box: 'h-9 w-9', title: 'text-base', sub: 'text-[9px]' },
    md: { box: 'h-11 w-11', title: 'text-lg', sub: 'text-[9px]' },
    lg: { box: 'h-14 w-14', title: 'text-2xl', sub: 'text-[10px]' },
    xl: { box: 'h-20 w-20', title: 'text-3xl', sub: 'text-[11px]' },
  };
  const s = sizes[size] || sizes.md;

  return (
    <span className="group inline-flex items-center gap-2.5 select-none">
      {/* Matte charcoal badge keeps the white CINOVA emblem crisp in both dark & light themes */}
      <span
        className={`relative flex ${s.box} shrink-0 items-center justify-center rounded-full border border-cinova-border bg-[#141414]`}
      >
        <img
          src={CINEMA_IMAGES.cinovaLogo}
          alt="CINOVA SyncWorld Logo"
          className="relative h-full w-full rounded-full object-contain p-0.5"
        />
      </span>

      {showWordmark && (
        <span className="flex flex-col leading-none">
          <span className={`font-display ${s.title} font-bold tracking-[0.14em] text-cinova-text`}>
            CIN
            <span className="text-cinova-gold-text">OVA</span>
          </span>
          {showTagline && (
            <span
              className={`mt-1 ${s.sub} font-medium uppercase tracking-[0.24em] text-cinova-secondary-text`}
            >
              SyncWorld
            </span>
          )}
        </span>
      )}
    </span>
  );
}
