import { Link, useLocation } from 'react-router-dom';
import { BarChart3, Globe, Menu, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useBuddies } from '../context/BuddyContext';
import AssetSvgIcon from './AssetSvgIcon';
import BrandLogo from './BrandLogo';
import NotificationBell from './NotificationBell';
import ThemeToggle from './ThemeToggle';
import UserAvatar from './UserAvatar';

export default function Navbar() {
  const { user } = useAuth();
  const { totalNotifications } = useBuddies();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems = user
    ? [
        { to: '/dashboard', label: 'Dashboard', iconName: 'dashboard' },
        { to: '/rooms', label: 'Explore Rooms', lucideIcon: Globe },
        { to: '/buddies', label: 'Friends', iconName: 'twopeople', badge: totalNotifications },
        { to: '/history', label: 'Watch History', iconName: 'watchhistory' },
        { to: '/analytics', label: 'Analytics', lucideIcon: BarChart3 },
      ]
    : [];

  const isActive = (path) => location.pathname === path;

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname, location.hash]);

  const publicAnchors = [
    { href: '#features', label: 'Features' },
    { href: '#how-it-works', label: 'How It Works' },
    { href: '#about', label: 'About' },
  ];

  const isLanding = location.pathname === '/';

  const handleAnchorClick = (e, hash) => {
    setMobileOpen(false);
    if (isLanding) {
      e.preventDefault();
      const target = document.querySelector(hash);
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        window.history.replaceState(null, '', hash);
      }
    }
  };

  return (
    <header className="sticky top-0 z-40 border-b border-cinova-border bg-cinova-secondary">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
        <Link to={user ? '/dashboard' : '/'} className="flex items-center">
          <BrandLogo size="sm" showTagline />
        </Link>

        {/* Desktop Nav */}
        <nav aria-label="Primary navigation" className="hidden items-center gap-1 md:flex">
          {navItems.map(({ to, label, iconName, lucideIcon: LucideIcon, badge }) => {
            const active = isActive(to);
            return (
              <Link
                key={to}
                to={to}
                className={`group relative flex min-h-[38px] items-center gap-2 rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors duration-150 ${
                  active
                    ? 'border-cinova-gold/50 bg-cinova-gold-muted text-cinova-gold-text'
                    : 'border-transparent text-cinova-secondary-text hover:bg-cinova-elevated hover:text-cinova-text'
                }`}
              >
                {LucideIcon ? (
                  <LucideIcon
                    strokeWidth={1.75}
                    className={`h-4 w-4 ${
                      active ? 'text-cinova-gold-text' : 'text-cinova-secondary-text group-hover:text-cinova-gold-text'
                    }`}
                  />
                ) : (
                  <AssetSvgIcon
                    name={iconName}
                    className={`h-4 w-4 ${
                      active ? 'text-cinova-gold-text' : 'text-cinova-secondary-text group-hover:text-cinova-gold-text'
                    }`}
                  />
                )}
                <span className="whitespace-nowrap">{label}</span>
                {badge > 0 && (
                  <span className="inline-flex min-w-[18px] items-center justify-center rounded-full bg-cinova-gold px-1.5 py-0.5 text-[10px] font-bold leading-none text-cinova-on-gold">
                    {badge}
                  </span>
                )}
              </Link>
            );
          })}

          {user ? (
            <div className="ml-2 flex items-center gap-2 border-l border-cinova-border pl-2.5">
              <ThemeToggle />
              <NotificationBell />
              <Link
                to="/profile"
                className={`group flex min-h-[38px] items-center gap-2 rounded-full border py-1 pl-1 pr-3 text-sm transition-colors duration-150 ${
                  isActive('/profile')
                    ? 'border-cinova-gold bg-cinova-gold-muted text-cinova-text'
                    : 'border-cinova-border bg-cinova-card text-cinova-text hover:border-cinova-gold'
                }`}
              >
                <UserAvatar
                  src={user.avatar}
                  name={user.name}
                  sizeClass="h-7 w-7"
                  textClass="text-xs"
                  bgClass="bg-cinova-secondary"
                >
                  <span
                    className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-cinova-card ${
                      user.presence_status === 'busy' ? 'bg-cinova-danger' : 'bg-cinova-success'
                    }`}
                  />
                </UserAvatar>
                <span className="max-w-[120px] truncate font-medium text-cinova-text">
                  {user.name}
                </span>
              </Link>
            </div>
          ) : (
            <div className="flex items-center gap-1.5">
              {publicAnchors.map(({ href, label }) => (
                <a
                  key={href}
                  href={isLanding ? href : `/${href}`}
                  onClick={(e) => handleAnchorClick(e, href)}
                  className="rounded-lg px-3 py-2 text-sm font-medium text-cinova-secondary-text transition-colors hover:bg-cinova-elevated hover:text-cinova-text"
                >
                  {label}
                </a>
              ))}
              <div className="ml-1 flex items-center gap-2 border-l border-cinova-border pl-3">
                <ThemeToggle />
                <Link
                  to="/login"
                  className="btn-secondary inline-flex min-h-[38px] items-center rounded-lg px-3.5 py-1.5 text-sm font-medium"
                >
                  Sign In
                </Link>
                <Link
                  to="/register"
                  className="btn-primary inline-flex min-h-[38px] items-center rounded-lg px-4 py-1.5 text-sm font-semibold"
                >
                  Get Started
                </Link>
              </div>
            </div>
          )}
        </nav>

        {/* Mobile right controls */}
        <div className="flex items-center gap-2 md:hidden">
          <ThemeToggle />
          {user && <NotificationBell />}
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-cinova-border bg-cinova-card text-cinova-text transition-colors hover:border-cinova-gold"
            aria-label="Toggle menu"
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Menu */}
      {mobileOpen && (
        <nav
          aria-label="Mobile navigation"
          className="border-t border-cinova-border bg-cinova-secondary px-4 py-4 md:hidden"
        >
          {user ? (
            <div className="flex flex-col gap-1">
              {navItems.map(({ to, label, iconName, lucideIcon: LucideIcon, badge }) => (
                <Link
                  key={to}
                  to={to}
                  onClick={() => setMobileOpen(false)}
                  className={`flex min-h-[44px] items-center justify-between rounded-lg border px-3.5 py-2.5 text-sm font-medium transition-colors ${
                    isActive(to)
                      ? 'border-cinova-gold/50 bg-cinova-gold-muted text-cinova-gold-text'
                      : 'border-transparent text-cinova-secondary-text hover:bg-cinova-elevated hover:text-cinova-text'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    {LucideIcon ? (
                      <LucideIcon className="h-4 w-4" strokeWidth={1.75} />
                    ) : (
                      <AssetSvgIcon name={iconName} className="h-4 w-4" />
                    )}
                    {label}
                  </span>
                  {badge > 0 && (
                    <span className="rounded-full bg-cinova-gold px-2 py-0.5 text-[10px] font-bold text-cinova-on-gold">
                      {badge}
                    </span>
                  )}
                </Link>
              ))}

              <Link
                to="/profile"
                onClick={() => setMobileOpen(false)}
                className={`mt-2 flex min-h-[48px] items-center gap-3 rounded-lg border px-3 py-2.5 transition-colors ${
                  isActive('/profile')
                    ? 'border-cinova-gold bg-cinova-gold-muted'
                    : 'border-cinova-border bg-cinova-card hover:border-cinova-gold'
                }`}
              >
                <UserAvatar
                  src={user.avatar}
                  name={user.name}
                  sizeClass="h-8 w-8"
                  textClass="text-xs"
                  bgClass="bg-cinova-secondary"
                />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold text-cinova-text">
                    {user.name}
                  </span>
                  {user.email && (
                    <span className="block truncate text-xs text-cinova-secondary-text">
                      {user.email}
                    </span>
                  )}
                </span>
              </Link>
            </div>
          ) : (
            <div className="flex flex-col gap-1.5">
              {publicAnchors.map(({ href, label }) => (
                <a
                  key={href}
                  href={isLanding ? href : `/${href}`}
                  onClick={(e) => handleAnchorClick(e, href)}
                  className="flex min-h-[44px] items-center rounded-lg px-3.5 py-2.5 text-sm font-medium text-cinova-secondary-text transition-colors hover:bg-cinova-elevated hover:text-cinova-text"
                >
                  {label}
                </a>
              ))}
              <div className="mt-2 grid grid-cols-2 gap-2">
                <Link
                  to="/login"
                  onClick={() => setMobileOpen(false)}
                  className="btn-secondary inline-flex min-h-[44px] items-center justify-center rounded-lg px-4 py-2.5 text-sm font-medium"
                >
                  Sign In
                </Link>
                <Link
                  to="/register"
                  onClick={() => setMobileOpen(false)}
                  className="btn-primary inline-flex min-h-[44px] items-center justify-center rounded-lg px-4 py-2.5 text-sm font-semibold"
                >
                  Get Started
                </Link>
              </div>
            </div>
          )}
        </nav>
      )}
    </header>
  );
}
