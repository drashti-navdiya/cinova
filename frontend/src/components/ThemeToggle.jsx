import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';

export default function ThemeToggle({ className = '', showLabel = false }) {
  const { isDark, toggleTheme } = useTheme();
  const label = isDark ? 'Switch to light mode' : 'Switch to dark mode';

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={label}
      title={label}
      className={`group inline-flex items-center justify-center gap-2 rounded-lg border border-cinova-border bg-cinova-card text-cinova-text transition-colors duration-200 hover:border-[#C5A45D]/70 hover:bg-cinova-elevated hover:text-[#C5A45D] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cinova-gold ${
        showLabel ? 'min-h-[40px] px-3 py-2 text-xs font-medium' : 'h-9 w-9'
      } ${className}`}
    >
      {isDark ? (
        <Sun
          className="h-4 w-4 shrink-0 text-current transition-colors duration-200 group-hover:text-[#C5A45D]"
          strokeWidth={1.85}
        />
      ) : (
        <Moon
          className="h-4 w-4 shrink-0 text-current transition-colors duration-200 group-hover:text-[#C5A45D]"
          strokeWidth={1.85}
        />
      )}
      {showLabel && <span>{isDark ? 'Light Mode' : 'Dark Mode'}</span>}
    </button>
  );
}
