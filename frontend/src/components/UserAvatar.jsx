import { useEffect, useState } from 'react';
import { getInitials } from '../utils/format';

/**
 * Reusable avatar component with lazy loading and automatic fallback to initials
 * when no avatar is set or an image fails to load.
 */
export default function UserAvatar({
  src,
  name = '',
  sizeClass = 'h-9 w-9',
  textClass = 'text-xs',
  borderClass = 'border border-[#263449]',
  bgClass = 'bg-[#131D2D]',
  className = '',
  loading = 'lazy',
  children,
}) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [src]);

  const showImage = Boolean(src) && !imgFailed;

  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center rounded-full font-bold text-white ${sizeClass} ${textClass} ${borderClass} ${bgClass} ${className}`}
    >
      {showImage ? (
        <img
          src={src}
          alt={name || 'User avatar'}
          loading={loading}
          decoding="async"
          onError={() => setImgFailed(true)}
          className="h-full w-full rounded-full object-cover"
        />
      ) : (
        <span aria-hidden="true">{getInitials(name)}</span>
      )}
      {children}
    </span>
  );
}
