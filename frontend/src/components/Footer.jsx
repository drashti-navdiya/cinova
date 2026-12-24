import { Link } from 'react-router-dom';
import BrandLogo from './BrandLogo';
import { useAuth } from '../context/AuthContext';

export default function Footer() {
  const { user } = useAuth();

  const linkClass =
    'inline-flex min-h-[34px] items-center rounded transition-colors duration-200 hover:text-cinova-gold-text focus-visible:text-cinova-gold-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cinova-gold';

  return (
    <footer className="mt-16 border-t border-cinova-border bg-cinova-secondary text-cinova-text">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-12">
        <div className="grid gap-8 md:grid-cols-12 md:gap-6 lg:gap-10">
          {/* Brand Section */}
          <div className="md:col-span-5">
            <Link
              to={user ? '/dashboard' : '/'}
              className="inline-flex rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cinova-gold"
            >
              <BrandLogo size="md" showTagline />
            </Link>

            <p className="mt-4 max-w-sm text-sm leading-relaxed text-cinova-secondary-text">
              A refined watch-together space for synchronized screenings, real-time conversation,
              and shared playlists.
            </p>
          </div>

          {/* Navigation Columns */}
          <div className="grid grid-cols-2 gap-7 sm:grid-cols-3 md:col-span-7 md:gap-6">
            <div>
              <h4 className="font-display text-xs font-semibold uppercase tracking-[0.16em] text-cinova-gold-text">
                Explore
              </h4>
              <ul className="mt-3 space-y-1 text-sm text-cinova-secondary-text">
                <li>
                  <Link to="/" className={linkClass}>
                    Home
                  </Link>
                </li>
                {user ? (
                  <>
                    <li>
                      <Link to="/rooms" className={linkClass}>
                        Explore Rooms
                      </Link>
                    </li>
                    <li>
                      <Link to="/dashboard" className={linkClass}>
                        Dashboard
                      </Link>
                    </li>
                    <li>
                      <Link to="/buddies" className={linkClass}>
                        Friends
                      </Link>
                    </li>
                    <li>
                      <Link to="/history" className={linkClass}>
                        Watch History
                      </Link>
                    </li>
                  </>
                ) : (
                  <>
                    <li>
                      <Link to="/login" className={linkClass}>
                        Sign In
                      </Link>
                    </li>
                    <li>
                      <Link to="/register" className={linkClass}>
                        Create Account
                      </Link>
                    </li>
                  </>
                )}
              </ul>
            </div>

            <div>
              <h4 className="font-display text-xs font-semibold uppercase tracking-[0.16em] text-cinova-gold-text">
                Account
              </h4>
              <ul className="mt-3 space-y-1 text-sm text-cinova-secondary-text">
                {user ? (
                  <>
                    <li>
                      <Link to="/profile" className={linkClass}>
                        Profile &amp; Security
                      </Link>
                    </li>
                    <li>
                      <Link to="/analytics" className={linkClass}>
                        Analytics
                      </Link>
                    </li>
                  </>
                ) : (
                  <>
                    <li>
                      <Link to="/login" className={linkClass}>
                        Sign In
                      </Link>
                    </li>
                    <li>
                      <Link to="/forgot-password" className={linkClass}>
                        Forgot Password
                      </Link>
                    </li>
                    <li>
                      <Link to="/register" className={linkClass}>
                        Join CINOVA
                      </Link>
                    </li>
                  </>
                )}
              </ul>
            </div>

            <div>
              <h4 className="font-display text-xs font-semibold uppercase tracking-[0.16em] text-cinova-gold-text">
                Legal
              </h4>
              <ul className="mt-3 space-y-1 text-sm text-cinova-secondary-text">
                <li>
                  <Link to="/privacy" className={linkClass}>
                    Privacy Policy
                  </Link>
                </li>
                <li>
                  <Link to="/terms" className={linkClass}>
                    Terms of Service
                  </Link>
                </li>
                <li>
                  <Link to="/dmca" className={linkClass}>
                    Copyright / DMCA
                  </Link>
                </li>
              </ul>
            </div>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-start justify-between gap-2 border-t border-cinova-border pt-6 text-xs text-cinova-secondary-text sm:flex-row sm:items-center">
          <p>© {new Date().getFullYear()} CINOVA. All rights reserved.</p>
          <p>Private &amp; public rooms · Synchronized playback</p>
        </div>
      </div>
    </footer>
  );
}
