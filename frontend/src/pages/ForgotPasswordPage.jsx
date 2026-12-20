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
    <div className="flex min-h-[calc(100vh-4rem)] items-center justify-center bg-[#070B14] px-4 py-10 text-white">
      <div className="w-full max-w-md rounded-2xl border border-[#263449] bg-[#101827] p-6 sm:p-8">
        <div className="mb-6">
          <div className="mb-4 inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-[#263449] bg-[#131D2D] text-[#00B7FF]">
            <Mail className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="font-display text-2xl font-bold text-white">Forgot password?</h1>
          <p className="mt-1.5 text-sm leading-relaxed text-[#B0BAC9]">
            Enter the email address linked to your CINOVA account and we’ll prepare a password
            reset link.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-4 flex items-start gap-2.5 rounded-xl border border-red-500/45 bg-[#1c090c] p-3.5 text-xs text-red-200 sm:text-sm"
          >
            <AssetSvgIcon name="info" className="mt-0.5 h-4 w-4 text-red-400" />
            <span>{error}</span>
          </div>
        )}

        {result && (
          <div
            role="status"
            className={`mb-4 flex items-start gap-2.5 rounded-xl border p-3.5 text-xs sm:text-sm ${
              result.emailConfigured
                ? 'border-emerald-500/45 bg-[#071f17] text-emerald-200'
                : 'border-amber-500/45 bg-[#291b06] text-amber-100'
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
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#B0BAC9]"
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

        <div className="mt-6 border-t border-[#1B263B] pt-4 text-center">
          <Link
            to="/login"
            className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-[#00B7FF] hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Sign In
          </Link>
        </div>
      </div>
    </div>
  );
}
