import { Link, useLocation } from 'react-router-dom';
import { BarChart3, Globe, Menu, X, Zap } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useBuddies } from '../context/BuddyContext';
import AssetSvgIcon from './AssetSvgIcon';
import BrandLogo from './BrandLogo';
import NotificationBell from './NotificationBell';
import UserAvatar from './UserAvatar';

export default function Navbar() {
  const { user } = useAuth();
  const { totalNotifications } = useBuddies();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems = user
    ? [
        { to: '/dashboard', label: 'Dashboard', iconName: 'dashboard' },
        { to: '/rooms', label: 'Public Rooms', lucideIcon: Globe },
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
    <header className="sticky top-0 z-40 border-b border-[#263449] bg-[#050B18]">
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
                className={`group relative flex min-h-[40px] items-center gap-2 rounded-xl border px-3 py-2 text-sm font-medium transition-colors duration-150 ${
                  active
                    ? 'btn-primary'
                    : 'border-transparent text-[#B0BAC9] hover:border-[#263449] hover:bg-[#131D2D] hover:text-[#FFFFFF]'
                }`}
              >
                {LucideIcon ? (
                  <LucideIcon
                    className={`h-4 w-4 ${
                      active ? 'text-[#FFFFFF]' : 'text-[#B0BAC9] group-hover:text-[#00D4FF]'
                    }`}
                  />
                ) : (
                  <AssetSvgIcon
                    name={iconName}
                    className={`h-4 w-4 ${
                      active ? 'text-[#FFFFFF]' : 'text-[#B0BAC9] group-hover:text-[#00D4FF]'
                    }`}
                  />
                )}
                <span className="whitespace-nowrap">{label}</span>
                {badge > 0 && (
                  <span className="inline-flex min-w-[18px] items-center justify-center rounded-full bg-white px-1.5 py-0.5 text-[10px] font-bold leading-none text-[#050B18]">
                    {badge}
                  </span>
                )}
              </Link>
            );
          })}

          {user ? (
            <div className="ml-2 flex items-center gap-2 border-l border-[#263449] pl-2.5">
              <NotificationBell />
              <Link
                to="/profile"
                className={`group flex min-h-[40px] items-center gap-2.5 rounded-full border py-1 pl-1 pr-3.5 text-sm text-[#FFFFFF] transition-colors duration-150 ${
                  isActive('/profile')
                    ? 'border-[#00B7FF] bg-[#0073E6]'
                    : 'border-[#263449] bg-[#101827] hover:border-[#008CFF] hover:bg-[#131D2D]'
                }`}
              >
                <UserAvatar
                  src={user.avatar}
                  name={user.name}
                  sizeClass="h-7 w-7"
                  textClass="text-xs"
                  bgClass="bg-[#050B18]"
                >
                  <span
                    className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#050B18] ${
                      user.presence_status === 'busy' ? 'bg-red-500' : 'bg-emerald-400'
                    }`}
                  />
                </UserAvatar>
                <span className="max-w-[120px] truncate font-medium text-[#FFFFFF]">
                  {user.name}
                </span>
              </Link>
            </div>
          ) : (
            <div className="flex items-center gap-1">
              <Link
                to="/rooms"
                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 py-2 text-sm font-medium transition-colors ${
                  isActive('/rooms')
                    ? 'border-[#008CFF] bg-[#0B1A33] text-white'
                    : 'border-transparent text-[#B0BAC9] hover:bg-[#131D2D] hover:text-white'
                }`}
              >
                <Globe className="h-4 w-4 text-[#00B7FF]" />
                <span>Public Rooms</span>
              </Link>
              {publicAnchors.map(({ href, label }) => (
                <a
                  key={href}
                  href={isLanding ? href : `/${href}`}
                  onClick={(e) => handleAnchorClick(e, href)}
                  className="rounded-xl border border-transparent px-3 py-2 text-sm font-medium text-[#B0BAC9] transition-colors hover:bg-[#131D2D] hover:text-[#FFFFFF]"
                >
                  {label}
                </a>
              ))}
              <Link
                to="/login"
                className="ml-1 inline-flex min-h-[40px] items-center rounded-xl border border-[#263449] bg-[#101827] px-3.5 py-2 text-sm font-semibold text-white transition-colors hover:border-[#008CFF] hover:bg-[#131D2D]"
              >
                Sign In
              </Link>
              <Link
                to="/register"
                className="btn-primary ml-1 inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-bold"
              >
                <Zap className="h-3.5 w-3.5 fill-current text-[#FFFFFF]" />
                Enter CINOVA
              </Link>
            </div>
          )}
        </nav>

        {/* Mobile right controls (>=44x44 touch target) */}
        <div className="flex items-center gap-2 md:hidden">
          {user && <NotificationBell />}
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[#263449] bg-[#101827] text-[#FFFFFF] transition-colors hover:border-[#008CFF]"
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
          className="border-t border-[#263449] bg-[#050B18] px-4 py-4 md:hidden"
        >
          {user ? (
            <div className="flex flex-col gap-1.5">
              {navItems.map(({ to, label, iconName, lucideIcon: LucideIcon, badge }) => (
                <Link
                  key={to}
                  to={to}
                  onClick={() => setMobileOpen(false)}
                  className={`flex min-h-[44px] items-center justify-between rounded-xl border px-3.5 py-2.5 text-sm font-medium transition-colors ${
                    isActive(to)
                      ? 'btn-primary'
                      : 'border-transparent text-[#B0BAC9] hover:bg-[#131D2D] hover:text-[#FFFFFF]'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    {LucideIcon ? (
                      <LucideIcon className="h-4 w-4" />
                    ) : (
                      <AssetSvgIcon name={iconName} className="h-4 w-4" />
                    )}
                    {label}
                  </span>
                  {badge > 0 && (
                    <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-[#050B18]">
                      {badge}
                    </span>
                  )}
                </Link>
              ))}

              <Link
                to="/profile"
                onClick={() => setMobileOpen(false)}
                className={`mt-2 flex min-h-[48px] items-center gap-3 rounded-xl border px-3 py-2.5 transition-colors ${
                  isActive('/profile')
                    ? 'border-[#00B7FF] bg-[#0073E6]'
                    : 'border-[#263449] bg-[#101827] hover:border-[#008CFF]'
                }`}
              >
                <UserAvatar
                  src={user.avatar}
                  name={user.name}
                  sizeClass="h-8 w-8"
                  textClass="text-xs"
                  bgClass="bg-[#050B18]"
                />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold text-[#FFFFFF]">
                    {user.name}
                  </span>
                  {user.email && (
                    <span className="block truncate text-xs text-[#B0BAC9]">{user.email}</span>
                  )}
                </span>
              </Link>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <Link
                to="/rooms"
                onClick={() => setMobileOpen(false)}
                className={`flex min-h-[44px] items-center gap-2 rounded-xl border px-3.5 py-2.5 text-sm font-medium transition-colors ${
                  isActive('/rooms')
                    ? 'border-[#008CFF] bg-[#0B1A33] text-white'
                    : 'border-transparent text-[#B0BAC9] hover:bg-[#131D2D] hover:text-white'
                }`}
              >
                <Globe className="h-4 w-4 text-[#00B7FF]" />
                Public Rooms
              </Link>
              {publicAnchors.map(({ href, label }) => (
                <a
                  key={href}
                  href={isLanding ? href : `/${href}`}
                  onClick={(e) => handleAnchorClick(e, href)}
                  className="flex min-h-[44px] items-center rounded-xl border border-transparent px-3.5 py-2.5 text-sm font-medium text-[#B0BAC9] transition-colors hover:bg-[#131D2D] hover:text-[#FFFFFF]"
                >
                  {label}
                </a>
              ))}
              <div className="mt-1 grid grid-cols-2 gap-2">
                <Link
                  to="/login"
                  onClick={() => setMobileOpen(false)}
                  className="btn-secondary inline-flex min-h-[44px] items-center justify-center rounded-xl px-4 py-2.5 text-sm font-semibold"
                >
                  Sign In
                </Link>
                <Link
                  to="/register"
                  onClick={() => setMobileOpen(false)}
                  className="btn-primary inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-bold"
                >
                  <Zap className="h-3.5 w-3.5 fill-current text-[#FFFFFF]" />
                  Sign Up
                </Link>
              </div>
            </div>
          )}
        </nav>
      )}
    </header>
  );
}
