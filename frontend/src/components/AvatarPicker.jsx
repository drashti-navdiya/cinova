import { useState } from 'react';
import { Check, Shuffle, Sparkles, X } from 'lucide-react';
import { FEMALE_AVATARS, GENZ_AVATARS, MALE_AVATARS } from '../utils/genZAvatars';
import { getInitials } from '../utils/format';

export default function AvatarPicker({
  value = '',
  onChange,
  compact = false,
  allowCustomUrl = true,
}) {
  const [tab, setTab] = useState('all'); // 'all' | 'female' | 'male'
  const [failedIds, setFailedIds] = useState(() => new Set());

  const visibleAvatars =
    tab === 'female' ? FEMALE_AVATARS : tab === 'male' ? MALE_AVATARS : GENZ_AVATARS;

  const handleImgError = (id) => {
    setFailedIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  };

  const handleRandom = () => {
    const pool = visibleAvatars.length > 0 ? visibleAvatars : GENZ_AVATARS;
    const candidates = pool.filter((a) => a.url !== value);
    const pickFrom = candidates.length > 0 ? candidates : pool;
    const picked = pickFrom[Math.floor(Math.random() * pickFrom.length)];
    if (picked) onChange?.(picked.url);
  };

  return (
    <div className="space-y-3.5">
      {/* Header & Category Filter Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div
          role="tablist"
          aria-label="Avatar categories"
          className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-cinova-border bg-cinova-secondary p-1 text-xs"
        >
          {[
            { id: 'all', label: `All (${GENZ_AVATARS.length})` },
            { id: 'female', label: `Female (${FEMALE_AVATARS.length})` },
            { id: 'male', label: `Male (${MALE_AVATARS.length})` },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              onClick={() => setTab(item.id)}
              className={`min-h-[38px] rounded-lg px-3 py-1.5 font-semibold transition-colors ${
                tab === item.id
                  ? 'bg-cinova-gold text-cinova-on-gold'
                  : 'text-cinova-secondary-text hover:text-cinova-text'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleRandom}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-cinova-border bg-cinova-elevated px-3 py-1.5 text-xs font-semibold text-cinova-text transition-colors hover:border-cinova-gold hover:bg-cinova-gold-muted"
          >
            <Shuffle className="h-3.5 w-3.5 text-cinova-gold" />
            Surprise Me
          </button>
          {value && (
            <button
              type="button"
              onClick={() => onChange?.('')}
              className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-cinova-border bg-transparent px-3 py-1.5 text-xs font-medium text-cinova-secondary-text transition-colors hover:bg-cinova-elevated hover:text-cinova-text"
              title="Clear selection"
            >
              <X className="h-3.5 w-3.5" />
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Avatar Grid */}
      <div
        className={`grid gap-2.5 overflow-y-auto overscroll-contain pr-1 ${
          compact
            ? 'max-h-56 grid-cols-3 sm:grid-cols-4 md:grid-cols-5'
            : 'max-h-72 grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5'
        }`}
      >
        {visibleAvatars.map((avatar) => {
          const isSelected = value === avatar.url;
          const imgFailed = failedIds.has(avatar.id);
          return (
            <button
              key={avatar.id}
              type="button"
              onClick={() => onChange?.(avatar.url)}
              aria-pressed={isSelected}
              className={`group relative flex flex-col items-center rounded-2xl border p-2.5 text-center transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C5A45D] ${
                isSelected
                  ? 'border-cinova-gold bg-cinova-elevated'
                  : 'border-cinova-border bg-cinova-secondary hover:border-cinova-gold hover:bg-cinova-elevated'
              }`}
            >
              {isSelected && (
                <span className="absolute right-2 top-2 z-10 flex h-5 w-5 items-center justify-center rounded-full bg-cinova-gold text-cinova-on-gold">
                  <Check className="h-3 w-3 stroke-[3]" />
                </span>
              )}

              <div
                className={`relative flex h-14 w-14 items-center justify-center overflow-hidden rounded-full border bg-cinova-elevated text-sm font-bold text-cinova-text sm:h-16 sm:w-16 ${
                  isSelected ? 'border-cinova-gold' : 'border-cinova-border'
                }`}
              >
                {imgFailed ? (
                  <span aria-hidden="true">{getInitials(avatar.name)}</span>
                ) : (
                  <img
                    src={avatar.url}
                    alt={`${avatar.name} avatar`}
                    loading="lazy"
                    decoding="async"
                    onError={() => handleImgError(avatar.id)}
                    className="h-full w-full object-cover"
                  />
                )}
              </div>

              <span className="mt-2 w-full truncate text-xs font-bold text-cinova-text">
                {avatar.name}
              </span>
              {!compact && (
                <span className="line-clamp-1 w-full text-[10px] text-cinova-secondary-text">
                  {avatar.style}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Optional Custom URL Input */}
      {allowCustomUrl && (
        <div className="pt-1">
          <label
            htmlFor="avatar-custom-url"
            className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-cinova-secondary-text"
          >
            <Sparkles className="h-3 w-3 text-cinova-gold" />
            Selected Path or Custom Image URL
          </label>
          <input
            id="avatar-custom-url"
            type="text"
            value={value}
            onChange={(e) => onChange?.(e.target.value)}
            placeholder="/avatars/female-01.png or https://example.com/avatar.jpg"
            className="input-field min-h-[44px] w-full rounded-xl px-3.5 py-2.5 text-xs"
          />
        </div>
      )}
    </div>
  );
}
