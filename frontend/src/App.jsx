import { lazy, Suspense, useEffect, useRef } from 'react';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { BuddyProvider } from './context/BuddyContext';
import { NotificationProvider } from './context/NotificationContext';
import { CallProvider } from './context/CallContext';
import Navbar from './components/Navbar';
import Footer from './components/Footer';
import BuddyToastOverlay from './components/BuddyToastOverlay';
import CallOverlay from './components/CallOverlay';
import ProtectedRoute from './components/ProtectedRoute';
import CinemaLoader from './components/CinemaLoader';

// Route-level code splitting to dramatically reduce initial JS bundle size
const LandingPage = lazy(() => import('./pages/LandingPage'));
const PublicRoomsPage = lazy(() => import('./pages/PublicRoomsPage'));
const RegisterPage = lazy(() => import('./pages/RegisterPage'));
const LoginPage = lazy(() => import('./pages/LoginPage'));
const ForgotPasswordPage = lazy(() => import('./pages/ForgotPasswordPage'));
const ResetPasswordPage = lazy(() => import('./pages/ResetPasswordPage'));
const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const BuddiesPage = lazy(() => import('./pages/BuddiesPage'));
const InviteJoinPage = lazy(() => import('./pages/InviteJoinPage'));
const RoomPage = lazy(() => import('./pages/RoomPage'));
const HistoryPage = lazy(() => import('./pages/HistoryPage'));
const SoloWatchPage = lazy(() => import('./pages/SoloWatchPage'));
const YouTubeSoloWatchPage = lazy(() => import('./pages/YouTubeSoloWatchPage'));
const ProfilePage = lazy(() => import('./pages/ProfilePage'));
const AnalyticsPage = lazy(() => import('./pages/AnalyticsPage'));
const PrivacyPolicyPage = lazy(() => import('./pages/PrivacyPolicyPage'));
const TermsOfServicePage = lazy(() => import('./pages/TermsOfServicePage'));
const DmcaPolicyPage = lazy(() => import('./pages/DmcaPolicyPage'));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage'));

function ScrollManager() {
  const { pathname, hash } = useLocation();

  useEffect(() => {
    if (hash) {
      let attempts = 0;
      const tryScroll = () => {
        const target = document.querySelector(hash);
        if (target) {
          target.scrollIntoView({ behavior: 'smooth', block: 'start' });
          return;
        }
        attempts += 1;
        if (attempts < 12) {
          setTimeout(tryScroll, 80);
        }
      };
      tryScroll();
    } else {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, [pathname, hash]);

  return null;
}

function AppShell() {
  const location = useLocation();
  const isTheaterRoom = location.pathname.startsWith('/room/');
  const currentPathRef = useRef(location.pathname + location.search);
  const lastNonRoomPathRef = useRef(
    location.pathname.startsWith('/room/') ||
      location.pathname === '/login' ||
      location.pathname === '/register' ||
      location.pathname.startsWith('/join/')
      ? null
      : location.pathname + location.search
  );

  useEffect(() => {
    const nextPath = location.pathname + location.search;
    const prevPath = currentPathRef.current;
    if (prevPath !== nextPath) {
      if (
        !prevPath.startsWith('/room/') &&
        prevPath !== '/login' &&
        prevPath !== '/register' &&
        !prevPath.startsWith('/join/')
      ) {
        lastNonRoomPathRef.current = prevPath;
      }
      currentPathRef.current = nextPath;
    }
  }, [location.pathname, location.search]);

  return (
    <div className="relative flex min-h-screen flex-col bg-cinova-bg text-cinova-text">
      <ScrollManager />
      <Navbar />
      <BuddyToastOverlay />
      <CallOverlay />

      <main className="flex-1">
        <Suspense fallback={<CinemaLoader label="Loading CINOVA..." />}>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route
              path="/rooms"
              element={
                <ProtectedRoute>
                  <PublicRoomsPage />
                </ProtectedRoute>
              }
            />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
            <Route path="/join/:inviteToken" element={<InviteJoinPage />} />
            <Route path="/privacy" element={<PrivacyPolicyPage />} />
            <Route path="/terms" element={<TermsOfServicePage />} />
            <Route path="/dmca" element={<DmcaPolicyPage />} />

            <Route
              path="/dashboard"
              element={
                <ProtectedRoute>
                  <DashboardPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/buddies"
              element={
                <ProtectedRoute>
                  <BuddiesPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/room/:roomId"
              element={
                <ProtectedRoute>
                  <RoomPage getFallbackBackRoute={() => lastNonRoomPathRef.current} />
                </ProtectedRoute>
              }
            />
            <Route
              path="/history"
              element={
                <ProtectedRoute>
                  <HistoryPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/watch/yt/:externalVideoId"
              element={
                <ProtectedRoute>
                  <YouTubeSoloWatchPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/watch/:videoId"
              element={
                <ProtectedRoute>
                  <SoloWatchPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/analytics"
              element={
                <ProtectedRoute>
                  <AnalyticsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/profile"
              element={
                <ProtectedRoute>
                  <ProfilePage />
                </ProtectedRoute>
              }
            />

            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </Suspense>
      </main>

      {!isTheaterRoom && <Footer />}
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <BrowserRouter>
          <NotificationProvider>
            <BuddyProvider>
              <CallProvider>
                <AppShell />
              </CallProvider>
            </BuddyProvider>
          </NotificationProvider>
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  );
}
