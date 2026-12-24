import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Eye, EyeOff, KeyRound } from 'lucide-react';
import api from '../services/api';
import AssetSvgIcon from '../components/AssetSvgIcon';

export default function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!token) {
      setError('This reset link is missing a valid token.');
      return;
    }
    if (newPassword.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      await api.post('/auth/reset-password', { token, newPassword, confirmPassword });
      setDone(true);
    } catch (err) {
      setError(
        err.response?.data?.message ||
          'Unable to reset your password. The link may have expired.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-[calc(100vh-4rem)] items-center justify-center bg-cinova-bg px-4 py-10 text-cinova-text">
      <div className="w-full max-w-md rounded-2xl border border-cinova-border bg-cinova-card p-6 sm:p-8">
        <div className="mb-6">
          <div className="mb-4 inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-cinova-border bg-cinova-elevated text-cinova-gold-text">
            <KeyRound className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="font-display text-2xl font-bold text-cinova-text">Set a new password</h1>
          <p className="mt-1.5 text-sm leading-relaxed text-cinova-secondary-text">
            Choose a strong password (at least 8 characters). Updating your password signs out any
            other active devices.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-4 flex items-start gap-2.5 rounded-xl border border-cinova-danger-border bg-cinova-danger-bg p-3.5 text-xs text-cinova-danger sm:text-sm"
          >
            <AssetSvgIcon name="info" className="mt-0.5 h-4 w-4 text-cinova-danger" />
            <span>{error}</span>
          </div>
        )}

        {done ? (
          <div className="space-y-4">
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-xl border border-cinova-success-border bg-cinova-success-bg p-4 text-sm text-cinova-success"
            >
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-cinova-success" />
              <span>Your password has been updated. You can now sign in with it.</span>
            </div>
            <Link
              to="/login"
              className="btn-primary inline-flex min-h-[48px] w-full items-center justify-center rounded-xl py-3 text-sm font-bold"
            >
              Continue to Sign In
            </Link>
          </div>
        ) : !token ? (
          <div className="space-y-4">
            <p className="rounded-xl border border-cinova-warning-border bg-cinova-warning-bg p-3.5 text-xs text-cinova-warning sm:text-sm">
              No reset token was found in this URL. Request a fresh link from the Forgot Password
              page.
            </p>
            <Link
              to="/forgot-password"
              className="btn-primary inline-flex min-h-[48px] w-full items-center justify-center rounded-xl py-3 text-sm font-bold"
            >
              Request New Reset Link
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="reset-new-password"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-cinova-secondary-text"
              >
                New Password
              </label>
              <div className="relative">
                <input
                  id="reset-new-password"
                  type={showNew ? 'text' : 'password'}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  className="input-field min-h-[44px] w-full rounded-xl py-3 pl-4 pr-12 text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowNew((v) => !v)}
                  aria-label={showNew ? 'Hide new password' : 'Show new password'}
                  className="absolute right-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-cinova-secondary-text hover:text-cinova-text"
                >
                  {showNew ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="reset-confirm-password"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-cinova-secondary-text"
              >
                Confirm New Password
              </label>
              <div className="relative">
                <input
                  id="reset-confirm-password"
                  type={showConfirm ? 'text' : 'password'}
                  required
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter new password"
                  className="input-field min-h-[44px] w-full rounded-xl py-3 pl-4 pr-12 text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirm((v) => !v)}
                  aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
                  className="absolute right-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-cinova-secondary-text hover:text-cinova-text"
                >
                  {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="btn-primary min-h-[48px] w-full rounded-xl py-3 text-sm font-bold disabled:opacity-60"
            >
              {submitting ? 'Updating...' : 'Reset Password'}
            </button>
          </form>
        )}

        <div className="mt-6 border-t border-cinova-border-subtle pt-4 text-center">
          <Link
            to="/login"
            className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-cinova-gold-text hover:text-cinova-text"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Sign In
          </Link>
        </div>
      </div>
    </div>
  );
}
