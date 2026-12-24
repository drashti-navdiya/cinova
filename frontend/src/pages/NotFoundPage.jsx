import { Link } from 'react-router-dom';
import { Compass, Globe, Home } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function NotFoundPage() {
  const { user } = useAuth();

  return (
    <div className="flex min-h-[calc(100vh-8rem)] items-center justify-center bg-cinova-bg px-4 py-16 text-cinova-text">
      <div className="w-full max-w-lg rounded-2xl border border-cinova-border bg-cinova-card p-8 text-center sm:p-10">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-cinova-border bg-cinova-elevated text-cinova-gold-text">
          <Compass className="h-7 w-7" aria-hidden="true" />
        </div>
        <p className="font-mono mt-5 text-xs font-bold uppercase tracking-[0.25em] text-cinova-gold-text">
          Error 404
        </p>
        <h1 className="font-display mt-2 text-2xl font-bold text-cinova-text sm:text-3xl">
          Screen Not Found
        </h1>
        <p className="mt-2.5 text-sm leading-relaxed text-cinova-secondary-text">
          The page you’re looking for doesn’t exist or may have moved. Head back to the lobby to
          keep watching.
        </p>

        <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row">
          <Link
            to={user ? '/dashboard' : '/'}
            className="btn-primary inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-6 py-2.5 text-sm font-bold"
          >
            <Home className="h-4 w-4" />
            {user ? 'Go to Dashboard' : 'Back to Home'}
          </Link>
          <Link
            to="/rooms"
            className="btn-secondary inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-6 py-2.5 text-sm font-semibold"
          >
            <Globe className="h-4 w-4 text-cinova-gold-text" />
            Browse Public Rooms
          </Link>
        </div>
      </div>
    </div>
  );
}
