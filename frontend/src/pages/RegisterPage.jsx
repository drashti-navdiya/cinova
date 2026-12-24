import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Eye,
  EyeOff,
  Loader2,
  Sparkles,
  X,
} from 'lucide-react';
import AssetSvgIcon from '../components/AssetSvgIcon';
import { useAuth } from '../context/AuthContext';
import { CINEMA_IMAGES } from '../assets/images';
import { GENZ_AVATARS } from '../utils/genZAvatars';
import BrandLogo from '../components/BrandLogo';
import AvatarPicker from '../components/AvatarPicker';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function getPasswordStrength(value) {
  if (!value) return { score: 0, label: '', barClass: 'bg-cinova-border', textClass: 'text-cinova-secondary-text' };
  let score = 0;
  if (value.length >= 6) score += 1;
  if (value.length >= 10) score += 1;
  if (/[A-Z]/.test(value) && /[a-z]/.test(value)) score += 1;
  if (/\d/.test(value) || /[^A-Za-z0-9]/.test(value)) score += 1;

  if (value.length < 8) {
    return { score: 1, label: 'Too short (min 8 characters)', barClass: 'bg-cinova-danger', textClass: 'text-cinova-danger' };
  }
  if (score <= 2) {
    return { score: 2, label: 'Fair', barClass: 'bg-cinova-warning', textClass: 'text-cinova-warning' };
  }
  if (score === 3) {
    return { score: 3, label: 'Good', barClass: 'bg-cinova-gold', textClass: 'text-cinova-gold-text' };
  }
  return { score: 4, label: 'Strong', barClass: 'bg-cinova-success', textClass: 'text-cinova-success' };
}

export default function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo = location.state?.from || '/dashboard';

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [avatar, setAvatar] = useState('');
  const [avatarModalOpen, setAvatarModalOpen] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [touched, setTouched] = useState({ name: false, email: false, password: false, confirm: false });
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!avatarModalOpen) return undefined;
    const handleEsc = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setAvatarModalOpen(false);
      }
    };
    document.addEventListener('keydown', handleEsc);
    return () => document.removeEventListener('keydown', handleEsc);
  }, [avatarModalOpen]);

  const trimmedName = name.trim();
  const trimmedEmail = email.trim();
  const nameInvalid = touched.name && !trimmedName;
  const emailInvalid = touched.email && (!trimmedEmail || !EMAIL_REGEX.test(trimmedEmail));
  const passwordTooShort = touched.password && password.length > 0 && password.length < 8;
  const confirmEntered = confirmPassword.length > 0;
  const passwordsMatch = confirmEntered && password === confirmPassword;
  const passwordsMismatch = confirmEntered && password !== confirmPassword;
  const strength = getPasswordStrength(password);

  const selectedAvatarMeta = GENZ_AVATARS.find((item) => item.url === avatar) || null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setError('');
    setSuccessMsg('');
    setTouched({ name: true, email: true, password: true, confirm: true });

    if (!trimmedName) {
      setError('Full name is required.');
      return;
    }
    if (!trimmedEmail || !EMAIL_REGEX.test(trimmedEmail)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      await register(trimmedName, trimmedEmail, password, avatar || null);
      setSuccessMsg('Account created! Entering CINOVA...');
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setError(
        err.response?.data?.message ||
          (!err.response
            ? 'Unable to connect right now. Please check your internet connection and try again.'
            : 'Registration failed. Please try again.')
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative flex min-h-[calc(100vh-4rem)] items-center justify-center overflow-x-clip bg-cinova-bg px-4 py-8 text-cinova-text sm:px-6 sm:py-12">
      <div className="grid w-full max-w-5xl overflow-hidden rounded-2xl border border-cinova-border bg-cinova-card lg:grid-cols-12">
        {/* Left Branding Panel (compact banner on mobile/tablet, full split column on desktop) */}
        <div className="relative flex flex-col justify-between gap-6 overflow-hidden border-b border-cinova-border bg-cinova-secondary p-6 sm:p-8 lg:col-span-5 lg:border-b-0 lg:border-r lg:p-9">
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-cover bg-center opacity-25"
            style={{ backgroundImage: `url(${CINEMA_IMAGES.neonTheater})` }}
          />
          <div aria-hidden="true" className="absolute inset-0 bg-cinova-secondary/80" />

          <div className="relative">
            <BrandLogo size="md" showTagline />
          </div>

          <div className="relative space-y-3">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-cinova-border bg-cinova-elevated px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-cinova-text">
              <AssetSvgIcon name="video" className="h-3.5 w-3.5 text-cinova-gold-text" />
              Up to 5 Private Seats
            </span>
            <h2 className="font-display text-2xl font-bold leading-snug text-cinova-text sm:text-3xl">
              One Movie.{' '}
              <span className="text-cinova-gold-text">Infinite Reactions.</span>
            </h2>
            <p className="text-xs leading-relaxed text-cinova-secondary-text sm:text-sm">
              Bring your friends together. Create private watch rooms, share videos and enjoy
              synchronized playback.
            </p>
          </div>
        </div>

        {/* Right Form Panel */}
        <div className="p-6 sm:p-8 lg:col-span-7 lg:p-10">
          <div className="mb-6">
            <div className="mb-4 inline-flex h-11 w-11 items-center justify-center rounded-xl border border-cinova-border bg-cinova-elevated text-cinova-gold-text">
              <AssetSvgIcon name="addfriend" className="h-5 w-5 text-cinova-gold-text" />
            </div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-cinova-text sm:text-3xl">
              Claim your CINOVA pass
            </h1>
            <p className="mt-1 text-sm text-cinova-secondary-text">
              Join private watch rooms with friends and family.
            </p>
          </div>

          {location.state?.from === '/rooms' && !error && (
            <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-cinova-gold/45 bg-cinova-gold-muted p-3.5 text-sm text-cinova-secondary-text">
              <AssetSvgIcon name="info" className="mt-0.5 h-4 w-4 text-cinova-gold-text" />
              <span>Create a free account to browse and join Public Watch Rooms.</span>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="mb-5 flex items-start gap-2.5 rounded-xl border border-cinova-danger-border bg-cinova-danger-bg p-3.5 text-xs text-cinova-danger sm:text-sm"
            >
              <AssetSvgIcon name="info" className="mt-0.5 h-4 w-4 text-cinova-danger" />
              <span>{error}</span>
            </div>
          )}

          {successMsg && !error && (
            <div
              role="status"
              className="mb-5 flex items-center gap-2.5 rounded-xl border border-cinova-success-border bg-cinova-success-bg p-3.5 text-xs text-cinova-success sm:text-sm"
            >
              <AssetSvgIcon name="done" className="h-4 w-4 text-cinova-success" />
              <span>{successMsg}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            {/* Full Name */}
            <div>
              <label
                htmlFor="register-full-name"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-cinova-secondary-text"
              >
                Full Name
              </label>
              <div className="relative">
                <AssetSvgIcon
                  name="personsingle"
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-cinova-secondary-text"
                />
                <input
                  id="register-full-name"
                  type="text"
                  required
                  autoComplete="name"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (error) setError('');
                  }}
                  onBlur={() => setTouched((t) => ({ ...t, name: true }))}
                  placeholder="Alex Mercer"
                  className={`h-11 w-full rounded-xl border bg-cinova-secondary pl-10 pr-4 text-sm text-cinova-text placeholder:text-cinova-muted transition-colors focus:outline-none ${
                    nameInvalid
                      ? 'border-cinova-danger-border focus:border-cinova-danger'
                      : 'border-cinova-border focus:border-cinova-gold'
                  }`}
                />
              </div>
              {nameInvalid && (
                <p className="mt-1 text-xs text-cinova-danger">Please enter your full name.</p>
              )}
            </div>

            {/* Email Address */}
            <div>
              <label
                htmlFor="register-email"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-cinova-secondary-text"
              >
                Email Address
              </label>
              <div className="relative">
                <AssetSvgIcon
                  name="mail"
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-cinova-secondary-text"
                />
                <input
                  id="register-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (error) setError('');
                  }}
                  onBlur={() => setTouched((t) => ({ ...t, email: true }))}
                  placeholder="alex@example.com"
                  className={`h-11 w-full rounded-xl border bg-cinova-secondary pl-10 pr-4 text-sm text-cinova-text placeholder:text-cinova-muted transition-colors focus:outline-none ${
                    emailInvalid
                      ? 'border-cinova-danger-border focus:border-cinova-danger'
                      : 'border-cinova-border focus:border-cinova-gold'
                  }`}
                />
              </div>
              {emailInvalid && (
                <p className="mt-1 text-xs text-cinova-danger">
                  Please enter a valid email address (e.g. alex@example.com).
                </p>
              )}
            </div>

            {/* Password & Confirm Password */}
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="register-password"
                  className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-cinova-secondary-text"
                >
                  Password
                </label>
                <div className="relative">
                  <AssetSvgIcon
                    name="lock"
                    className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-cinova-secondary-text"
                  />
                  <input
                    id="register-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (error) setError('');
                    }}
                    onBlur={() => setTouched((t) => ({ ...t, password: true }))}
                    placeholder="Minimum 8 characters"
                    className={`h-11 w-full rounded-xl border bg-cinova-secondary pl-10 pr-11 text-sm text-cinova-text placeholder:text-cinova-muted transition-colors focus:outline-none ${
                      passwordTooShort
                        ? 'border-cinova-danger-border focus:border-cinova-danger'
                        : 'border-cinova-border focus:border-cinova-gold'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-cinova-secondary-text transition-colors hover:bg-cinova-card hover:text-cinova-text"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>

                {password ? (
                  <div className="mt-2">
                    <div className="grid grid-cols-4 gap-1">
                      {[1, 2, 3, 4].map((step) => (
                        <div
                          key={step}
                          className={`h-1 rounded-full transition-colors ${
                            strength.score >= step ? strength.barClass : 'bg-cinova-border-subtle'
                          }`}
                        />
                      ))}
                    </div>
                    <p className={`mt-1 text-[11px] font-medium ${strength.textClass}`}>
                      {strength.label}
                    </p>
                  </div>
                ) : (
                  <p className="mt-1.5 text-[11px] text-cinova-muted">At least 8 characters</p>
                )}
              </div>

              <div>
                <label
                  htmlFor="register-confirm-password"
                  className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-cinova-secondary-text"
                >
                  Confirm Password
                </label>
                <div className="relative">
                  <AssetSvgIcon
                    name="lock"
                    className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-cinova-secondary-text"
                  />
                  <input
                    id="register-confirm-password"
                    type={showConfirmPassword ? 'text' : 'password'}
                    required
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => {
                      setConfirmPassword(e.target.value);
                      if (error) setError('');
                    }}
                    onBlur={() => setTouched((t) => ({ ...t, confirm: true }))}
                    placeholder="Re-enter password"
                    className={`h-11 w-full rounded-xl border bg-cinova-secondary pl-10 pr-11 text-sm text-cinova-text placeholder:text-cinova-muted transition-colors focus:outline-none ${
                      passwordsMismatch
                        ? 'border-cinova-danger-border focus:border-cinova-danger'
                        : passwordsMatch
                        ? 'border-cinova-success-border focus:border-cinova-success-border'
                        : 'border-cinova-border focus:border-cinova-gold'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword((prev) => !prev)}
                    className="absolute right-2.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-cinova-secondary-text transition-colors hover:bg-cinova-card hover:text-cinova-text"
                    aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                  >
                    {showConfirmPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>

                {passwordsMismatch && (
                  <p className="mt-1.5 text-[11px] font-medium text-cinova-danger">
                    Passwords do not match.
                  </p>
                )}
                {passwordsMatch && (
                  <p className="mt-1.5 flex items-center gap-1 text-[11px] font-medium text-cinova-success">
                    <AssetSvgIcon name="done" className="h-3 w-3 text-cinova-success" />
                    Passwords match
                  </p>
                )}
              </div>
            </div>

            {/* Avatar Preview + Modal Selector */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-cinova-border bg-cinova-secondary p-3.5">
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full border border-cinova-gold bg-cinova-elevated text-xs font-bold text-cinova-text">
                  {avatar ? (
                    <img
                      src={avatar}
                      alt={selectedAvatarMeta?.name || 'Selected avatar'}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <AssetSvgIcon name="personsingle" className="h-5 w-5 text-cinova-gold-text" />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 text-xs font-bold text-cinova-text">
                    <Sparkles className="h-3.5 w-3.5 shrink-0 text-cinova-gold-text" />
                    <span>
                      {selectedAvatarMeta
                        ? `${selectedAvatarMeta.name} · ${selectedAvatarMeta.style}`
                        : 'Profile Avatar (Optional)'}
                    </span>
                  </p>
                  <p className="mt-0.5 text-[11px] text-cinova-secondary-text">
                    {avatar
                      ? 'Choose from 20 Gen-Z avatars or change anytime in Profile.'
                      : 'No avatar selected — your initials will be used instead.'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setAvatarModalOpen(true)}
                className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl border border-cinova-border bg-cinova-elevated px-3.5 py-2 text-xs font-bold text-cinova-text transition-colors hover:border-cinova-gold hover:bg-cinova-gold-muted"
              >
                <Sparkles className="h-3.5 w-3.5 text-cinova-gold-text" />
                <span>Choose Avatar</span>
              </button>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="btn-primary mt-2 inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl py-3.5 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Creating Account...</span>
                </>
              ) : (
                <>
                  <AssetSvgIcon name="addfriend" className="h-4 w-4 text-cinova-on-gold" />
                  <span>Create Account</span>
                </>
              )}
            </button>
            <p className="mt-3 text-center text-[11px] leading-relaxed text-cinova-muted">
              By creating an account, you agree to our{' '}
              <Link to="/terms" className="font-semibold text-cinova-gold-text hover:underline">
                Terms of Service
              </Link>{' '}
              and{' '}
              <Link to="/privacy" className="font-semibold text-cinova-gold-text hover:underline">
                Privacy Policy
              </Link>
              .
            </p>
          </form>

          <p className="mt-6 text-center text-sm text-cinova-secondary-text">
            Already have an account?{' '}
            <Link
              to="/login"
              state={{ from: redirectTo }}
              className="font-semibold text-cinova-gold-text transition-colors hover:text-cinova-text"
            >
              Sign in
            </Link>
          </p>
        </div>
      </div>

      {/* Gen-Z Avatar Selection Modal */}
      {avatarModalOpen && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setAvatarModalOpen(false);
          }}
          className="modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="register-avatar-modal-title"
            className="flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-cinova-border bg-cinova-card p-5 sm:p-6"
          >
            <div className="mb-4 flex items-center justify-between gap-3 border-b border-cinova-border pb-3.5">
              <div>
                <h2
                  id="register-avatar-modal-title"
                  className="font-display flex items-center gap-2 text-base font-bold text-cinova-text sm:text-lg"
                >
                  <Sparkles className="h-4 w-4 text-cinova-gold-text" />
                  Choose Your CINOVA Avatar
                </h2>
                <p className="mt-0.5 text-xs text-cinova-secondary-text">
                  Pick from 20 Gen-Z avatars, hit Surprise Me, or leave blank to use initials.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAvatarModalOpen(false)}
                aria-label="Close avatar picker"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-cinova-border bg-cinova-elevated text-cinova-secondary-text transition-colors hover:border-cinova-gold hover:text-cinova-text"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
              <AvatarPicker value={avatar} onChange={setAvatar} allowCustomUrl={false} />
            </div>

            <div className="mt-4 flex shrink-0 items-center justify-end gap-2.5 border-t border-cinova-border pt-4">
              <button
                type="button"
                onClick={() => setAvatarModalOpen(false)}
                className="btn-primary inline-flex min-h-[44px] items-center justify-center rounded-xl px-6 py-2 text-xs font-bold"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
