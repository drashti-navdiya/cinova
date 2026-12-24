import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Mail } from 'lucide-react';
import api from '../services/api';
import AssetSvgIcon from '../components/AssetSvgIcon';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setResult(null);

    const trimmed = email.trim();
    if (!trimmed) {
      setError('Please enter your email address.');
      return;
    }

    setSubmitting(true);
    try {
      const { data } = await api.post('/auth/forgot-password', { email: trimmed });
      setResult({
        message: data?.message || 'Password reset instructions have been processed.',
        emailConfigured: Boolean(data?.emailDeliveryConfigured),
      });
    } catch (err) {
      setError(
        err.response?.data?.message ||
          'Unable to process your request right now. Please try again later.'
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
            <Mail className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="font-display text-2xl font-bold text-cinova-text">Forgot password?</h1>
          <p className="mt-1.5 text-sm leading-relaxed text-cinova-secondary-text">
            Enter the email address linked to your CINOVA account and we’ll prepare a password
            reset link.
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

        {result && (
          <div
            role="status"
            className={`mb-4 flex items-start gap-2.5 rounded-xl border p-3.5 text-xs sm:text-sm ${
              result.emailConfigured
                ? 'border-cinova-success-border bg-cinova-success-bg text-cinova-success'
                : 'border-cinova-warning-border bg-cinova-warning-bg text-cinova-warning'
            }`}
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{result.message}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="forgot-email"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-cinova-secondary-text"
            >
              Email Address
            </label>
            <input
              id="forgot-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="alex@example.com"
              className="input-field min-h-[44px] w-full rounded-xl px-4 py-3 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="btn-primary min-h-[48px] w-full rounded-xl py-3 text-sm font-bold disabled:opacity-60"
          >
            {submitting ? 'Sending...' : 'Request Reset Link'}
          </button>
        </form>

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
