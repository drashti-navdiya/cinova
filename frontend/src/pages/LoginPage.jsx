import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, LogIn, Zap } from 'lucide-react';
import AssetSvgIcon from '../components/AssetSvgIcon';
import { useAuth } from '../context/AuthContext';
import { CINEMA_IMAGES } from '../assets/images';
import BrandLogo from '../components/BrandLogo';

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo = location.state?.from || '/dashboard';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);

    try {
      await login(email, password);
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setError(
        err.response?.data?.message ||
          (!err.response
            ? 'Unable to connect right now. Please check your internet connection and try again.'
            : 'Invalid email or password.')
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative flex min-h-[calc(100vh-4rem)] items-center justify-center overflow-x-clip bg-cinova-bg px-4 py-8 text-cinova-text sm:py-12">
      <div className="grid w-full max-w-4xl overflow-hidden rounded-2xl border border-cinova-border bg-cinova-card lg:grid-cols-12">
        {/* Left Showcase */}
        <div className="theater-scope relative hidden flex-col justify-between overflow-hidden border-r border-cinova-border bg-[#101010] p-8 lg:col-span-5 lg:flex">
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-cover bg-center"
            style={{ backgroundImage: `url(${CINEMA_IMAGES.heroScreeningRoom})` }}
          />
          <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/45 to-black/75" />

          <div className="relative">
            <BrandLogo size="md" showTagline />
          </div>

          <div className="relative space-y-3">
            <span className="inline-flex items-center rounded-full border border-[#C5A45D]/40 bg-black/50 px-3 py-1 text-[10px] font-medium uppercase tracking-[0.18em] text-[#C5A45D]">
              CINOVA Access
            </span>
            <h2 className="font-display text-2xl font-semibold leading-snug text-[#F5F3EE]">
              Your screening room awaits.
            </h2>
            <p className="text-xs leading-relaxed text-[#AAA69C]">
              Return to synchronized rooms, direct invites, and your personal Watch History.
            </p>
          </div>
        </div>

        {/* Right Form Panel */}
        <div className="p-6 sm:p-10 lg:col-span-7">
          <div className="mb-7">
            <div className="mb-4 inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-cinova-border bg-cinova-elevated text-cinova-gold-text">
              <LogIn className="h-6 w-6 text-cinova-gold-text" aria-hidden="true" />
            </div>
            <h1 className="font-display text-2xl font-bold text-cinova-text sm:text-3xl">
              Sign in to CINOVA
            </h1>
            <p className="mt-1 text-sm text-cinova-secondary-text">
              Welcome back — enter your watch rooms and Watch History.
            </p>
          </div>

          {location.state?.from === '/rooms' && !error && (
            <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-cinova-gold/45 bg-cinova-gold-muted p-3.5 text-sm text-cinova-secondary-text">
              <AssetSvgIcon name="info" className="mt-0.5 h-4 w-4 text-cinova-gold-text" />
              <span>Sign in or create an account to view and join Public Watch Rooms.</span>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="mb-5 flex items-start gap-2.5 rounded-xl border border-cinova-danger-border bg-cinova-danger-bg p-3.5 text-sm text-cinova-danger"
            >
              <AssetSvgIcon name="info" className="mt-0.5 h-4 w-4 text-cinova-danger" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="login-email"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-cinova-secondary-text"
              >
                Email Address
              </label>
              <div className="relative">
                <AssetSvgIcon
                  name="mail"
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-cinova-muted"
                />
                <input
                  id="login-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="alex@example.com"
                  className="input-field min-h-[44px] w-full rounded-xl py-3 pl-10 pr-4 text-sm outline-none"
                />
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label
                  htmlFor="login-password"
                  className="block text-xs font-semibold uppercase tracking-wider text-cinova-secondary-text"
                >
                  Password
                </label>
                <Link
                  to="/forgot-password"
                  className="text-xs font-semibold text-cinova-gold-text transition-colors hover:text-cinova-text"
                >
                  Forgot password?
                </Link>
              </div>
              <div className="relative">
                <AssetSvgIcon
                  name="lock"
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-cinova-muted"
                />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="input-field min-h-[44px] w-full rounded-xl py-3 pl-10 pr-12 text-sm outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-cinova-secondary-text transition-colors hover:bg-cinova-elevated hover:text-cinova-text"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="btn-primary mt-2 min-h-[48px] w-full rounded-xl py-3.5 text-sm font-bold disabled:opacity-60"
            >
              {submitting ? 'Signing In...' : 'Sign In'}
            </button>
          </form>

          <p className="mt-7 text-center text-sm text-cinova-secondary-text">
            New to CINOVA?{' '}
            <Link
              to="/register"
              state={{ from: redirectTo }}
              className="font-semibold text-cinova-gold-text transition-colors hover:text-cinova-text"
            >
              Create an account
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
