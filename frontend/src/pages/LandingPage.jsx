import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Crown,
  FastForward,
  Film,
  History,
  Maximize,
  MessageSquare,
  Pause,
  Play,
  Radio,
  RefreshCw,
  Rewind,
  Send,
  Users,
  Volume2,
  Wifi,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { CINEMA_IMAGES } from '../assets/images';
import StreamingPlatformHub from '../components/StreamingPlatformHub';

const FEATURES = [
  {
    icon: Play,
    title: 'Synchronized Playback',
    desc: 'Play, pause, and seek stay aligned across every screen in real time with member readiness indicators.',
  },
  {
    icon: Users,
    title: 'Private & Public Rooms',
    desc: 'Host invite-only watch rooms via room code or link, or open a room in the community lobby.',
  },
  {
    icon: MessageSquare,
    title: 'Live Room Chat',
    desc: 'Share thoughts, replies, and quick reactions alongside the video without leaving the screening.',
  },
  {
    icon: Film,
    title: 'Shared Video Uploads',
    desc: 'Upload supported video files directly into your room queue with instant local preview.',
  },
  {
    icon: History,
    title: 'Personal Watch History',
    desc: 'Keep track of completed screenings and resume unfinished videos where you paused.',
  },
  {
    icon: Clock,
    title: '7-Day Replay Vault',
    desc: 'Replay uploaded room videos for 7 days after a session closes while preserving your history.',
  },
];

const STEPS = [
  {
    step: '01',
    title: 'Create a Room',
    desc: 'Start a Private room for friends or a Public room in the lobby for synchronized YouTube watch parties.',
  },
  {
    step: '02',
    title: 'Invite or Discover',
    desc: 'Share your invite link or room code, or browse open rooms happening right now.',
  },
  {
    step: '03',
    title: 'Watch Together',
    desc: 'Load a video, join the voice or video call, chat live, and vote in room polls.',
  },
];

const PREVIEW_PARTICIPANTS = [
  { name: 'Chandu', role: 'Host', ready: true },
  { name: 'Maya', role: 'Member', ready: true },
  { name: 'Sam', role: 'Member', ready: true },
  { name: 'Riya', role: 'Member', ready: false },
];

const PREVIEW_CHAT = [
  { sender: 'Chandu', isHost: true, time: '21:14', text: 'Everyone ready for tonight’s screening?' },
  { sender: 'Maya', isHost: false, time: '21:14', text: 'Ready here — crisp audio and zero lag.' },
  { sender: 'Sam', isHost: false, time: '21:15', text: 'Looks great. Starting playback together.' },
];

export default function LandingPage() {
  const { user } = useAuth();

  return (
    <div className="min-h-full overflow-x-clip bg-cinova-bg text-cinova-text">
      {/* HERO SECTION — Balanced Editorial Layout */}
      <section className="border-b border-cinova-border bg-cinova-bg">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-16 lg:py-20">
          <div className="grid items-center gap-10 lg:grid-cols-12 lg:gap-12">
            {/* Left Copy */}
            <div className="lg:col-span-5">
              <p className="text-xs font-medium uppercase tracking-[0.2em] text-cinova-gold-text">
                Private &amp; Public Watch Parties
              </p>

              <h1 className="font-display mt-4 text-3xl font-bold leading-[1.12] tracking-tight text-cinova-text sm:text-4xl lg:text-5xl">
                Cinema, watched together in real time.
              </h1>

              <p className="mt-5 max-w-md text-sm leading-relaxed text-cinova-secondary-text sm:text-base">
                Create a quiet private screening room or join an open lobby. Watch videos in
                perfect sync with live chat, video calls, polls, and shared playlists.
              </p>

              <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
                {user ? (
                  <Link
                    to="/dashboard"
                    className="btn-primary inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg px-6 py-2.5 text-sm font-semibold"
                  >
                    Open Dashboard
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                ) : (
                  <Link
                    to="/register"
                    className="btn-primary inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg px-6 py-2.5 text-sm font-semibold"
                  >
                    Get Started Free
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                )}

                <Link
                  to={user ? '/rooms' : '/login'}
                  state={!user ? { from: '/rooms' } : undefined}
                  className="btn-secondary inline-flex min-h-[44px] items-center justify-center rounded-lg px-6 py-2.5 text-sm font-medium"
                >
                  {user ? 'Explore Rooms' : 'Sign In'}
                </Link>
              </div>
            </div>

            {/* Right Cinematic Hero Image */}
            <div className="lg:col-span-7">
              <div className="overflow-hidden rounded-xl border border-cinova-border bg-cinova-card">
                <img
                  src={CINEMA_IMAGES.heroScreeningRoom}
                  alt="Private luxury screening room with warm recessed lighting and cinema screen"
                  className="aspect-video w-full object-cover"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* WATCH ROOM PREVIEW */}
      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 sm:py-20">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-medium uppercase tracking-[0.18em] text-cinova-gold-text">
              The Watch Room
            </p>
            <h2 className="font-display mt-1.5 text-2xl font-semibold tracking-tight text-cinova-text sm:text-3xl">
              Designed around the screen.
            </h2>
          </div>
          <span className="rounded-md border border-cinova-border bg-cinova-secondary px-3 py-1 text-xs font-medium text-cinova-secondary-text">
            Interactive preview
          </span>
        </div>

        {/* Always-dark theater viewing preview for authenticity in both themes */}
        <div className="theater-scope overflow-hidden rounded-xl border border-[#34312A] p-3 sm:p-5">
          {/* Room Header */}
          <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#34312A] bg-[#181818] px-4 py-2.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="font-display text-sm font-semibold text-[#F5F3EE] sm:text-base">
                Evening Film Screening
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#6FAE89]/40 bg-[#6FAE89]/10 px-2.5 py-0.5 text-[11px] font-medium text-[#6FAE89]">
                <Radio className="h-3 w-3" />
                Synced Live
              </span>
              <span className="inline-flex items-center gap-1 rounded-md border border-[#34312A] bg-[#202020] px-2 py-0.5 text-[11px] text-[#AAA69C]">
                <Crown className="h-3 w-3 text-[#C5A45D]" />
                Host: <strong className="text-[#F5F3EE]">Chandu</strong>
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <span className="inline-flex items-center gap-1.5 rounded-md border border-[#34312A] bg-[#202020] px-2.5 py-1 text-[#F5F3EE]">
                <Users className="h-3 w-3 text-[#C5A45D]" />
                4 joined
              </span>
              <span className="rounded-md border border-[#34312A] bg-[#202020] px-2.5 py-1 font-mono font-medium text-[#C5A45D]">
                CNVA-8F2K
              </span>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-12">
            {/* Player */}
            <div className="space-y-3 lg:col-span-8">
              <div className="overflow-hidden rounded-lg border border-[#34312A] bg-black">
                <div className="flex items-center justify-between gap-2 border-b border-[#34312A] bg-[#181818] px-3.5 py-2 text-xs">
                  <div className="flex min-w-0 items-center gap-2">
                    <Film className="h-3.5 w-3.5 shrink-0 text-[#C5A45D]" />
                    <span className="truncate font-medium text-[#F5F3EE]">
                      alpine-dusk-cut.mp4
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1.5 text-[11px] text-[#AAA69C]">
                    <Wifi className="h-3 w-3 text-[#6FAE89]" />
                    Real-Time Sync
                  </span>
                </div>

                <div className="relative aspect-video w-full overflow-hidden bg-black">
                  <img
                    src={CINEMA_IMAGES.filmStillAlpine}
                    alt="Misty alpine mountain landscape film still inside the CINOVA player"
                    className="h-full w-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent" />

                  <div className="absolute inset-0 flex items-center justify-center">
                    <div className="flex h-14 w-14 items-center justify-center rounded-full border border-[#C5A45D]/70 bg-black/55 text-[#F5F3EE]">
                      <Pause className="h-5 w-5" />
                    </div>
                  </div>

                  {/* Controls */}
                  <div className="absolute inset-x-0 bottom-0 bg-[#101010]/90 px-3 py-2.5 sm:px-4">
                    <div className="mb-2 flex items-center gap-2.5 font-mono text-[11px]">
                      <span className="text-[#F5F3EE]">00:42:18</span>
                      <div className="h-1 flex-1 overflow-hidden rounded-full bg-[#34312A]">
                        <div className="h-full w-2/5 rounded-full bg-[#C5A45D]" />
                      </div>
                      <span className="text-[#AAA69C]">01:48:00</span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <div className="flex items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 rounded-md bg-[#C5A45D] px-2.5 py-1 font-semibold text-[#14120D]">
                          <Pause className="h-3 w-3" />
                          Pause All
                        </span>
                        <span className="hidden items-center gap-1 rounded-md border border-[#34312A] bg-[#202020] px-2 py-1 text-[#F5F3EE] sm:inline-flex">
                          <Rewind className="h-3 w-3 text-[#C5A45D]" />
                          -10s
                        </span>
                        <span className="hidden items-center gap-1 rounded-md border border-[#34312A] bg-[#202020] px-2 py-1 text-[#F5F3EE] sm:inline-flex">
                          +10s
                          <FastForward className="h-3 w-3 text-[#C5A45D]" />
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-md border border-[#34312A] bg-[#202020] px-2 py-1 text-[#F5F3EE]">
                          <RefreshCw className="h-3 w-3 text-[#C5A45D]" />
                          Sync
                        </span>
                        <Volume2 className="ml-1 hidden h-3.5 w-3.5 text-[#AAA69C] sm:block" />
                      </div>

                      <div className="flex items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 rounded-md border border-[#6FAE89]/40 bg-[#6FAE89]/10 px-2 py-1 font-medium text-[#6FAE89]">
                          <CheckCircle2 className="h-3 w-3" />
                          Ready
                        </span>
                        <span className="inline-flex items-center justify-center rounded-md border border-[#34312A] bg-[#202020] p-1 text-[#F5F3EE]">
                          <Maximize className="h-3.5 w-3.5" />
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Participants Row */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#34312A] bg-[#181818] px-3.5 py-2">
                <span className="text-xs text-[#AAA69C]">
                  Participants: <strong className="text-[#F5F3EE]">3 of 4</strong> ready
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {PREVIEW_PARTICIPANTS.map((p) => (
                    <span
                      key={p.name}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                        p.ready
                          ? 'border-[#6FAE89]/35 bg-[#6FAE89]/10 text-[#6FAE89]'
                          : 'border-[#34312A] bg-[#202020] text-[#AAA69C]'
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          p.ready ? 'bg-[#6FAE89]' : 'bg-[#8A867D]'
                        }`}
                      />
                      {p.name}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            {/* Chat Panel */}
            <div className="flex flex-col justify-between overflow-hidden rounded-lg border border-[#34312A] bg-[#181818] lg:col-span-4">
              <div>
                <div className="flex items-center justify-between border-b border-[#34312A] bg-[#202020] px-3.5 py-2.5">
                  <span className="font-display text-xs font-semibold text-[#F5F3EE]">
                    Room Chat
                  </span>
                  <span className="text-[11px] text-[#AAA69C]">4 online</span>
                </div>

                <div className="space-y-3.5 p-3.5 text-xs">
                  {PREVIEW_CHAT.map((msg, idx) => (
                    <div key={idx} className="space-y-1">
                      <div className="flex items-center gap-1.5 text-[10px]">
                        <span className="font-semibold text-[#F5F3EE]">{msg.sender}</span>
                        {msg.isHost && (
                          <span className="rounded border border-[#C5A45D]/40 bg-[#C5A45D]/10 px-1 py-0.5 text-[9px] font-medium text-[#C5A45D]">
                            Host
                          </span>
                        )}
                        <span className="font-mono text-[#8A867D]">{msg.time}</span>
                      </div>
                      <p className="rounded-lg border border-[#34312A] bg-[#202020] px-3 py-2 leading-relaxed text-[#F5F3EE]">
                        {msg.text}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="border-t border-[#34312A] bg-[#202020] p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex-1 rounded-md border border-[#34312A] bg-[#141414] px-3 py-2 text-[11px] text-[#8A867D]">
                    Write a message...
                  </span>
                  <span className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-[#C5A45D] text-[#14120D]">
                    <Send className="h-3.5 w-3.5" />
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* WHY CINOVA — Natural Photography Pairing */}
      <section
        id="about"
        className="scroll-mt-20 border-t border-cinova-border bg-cinova-secondary py-14 sm:py-20"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="grid items-center gap-8 lg:grid-cols-12 lg:gap-12">
            <div className="lg:col-span-6">
              <div className="overflow-hidden rounded-xl border border-cinova-border bg-cinova-card">
                <img
                  src={CINEMA_IMAGES.watchTogetherLounge}
                  alt="Friends relaxing together on a sofa watching a movie at home"
                  loading="lazy"
                  className="aspect-video w-full object-cover"
                />
              </div>
            </div>

            <div className="space-y-5 lg:col-span-6">
              <p className="text-xs font-medium uppercase tracking-[0.18em] text-cinova-gold-text">
                Why CINOVA
              </p>

              <h2 className="font-display text-2xl font-semibold tracking-tight text-cinova-text sm:text-3xl">
                Built for shared moments, not blurry screen-shares.
              </h2>

              <p className="text-sm leading-relaxed text-cinova-secondary-text sm:text-base">
                Screen-sharing compresses video quality and creates audio drift. CINOVA plays
                uploaded videos and YouTube links directly in each viewer’s room while keeping
                playback synchronized to the moment.
              </p>

              <div className="grid gap-4 pt-2 sm:grid-cols-2">
                <div className="surface-card rounded-xl p-5">
                  <p className="font-display text-2xl font-bold text-cinova-gold-text">Direct Sync</p>
                  <p className="mt-1.5 text-xs leading-relaxed text-cinova-secondary-text">
                    Full-resolution playback with synchronized play, pause, and seek controls.
                  </p>
                </div>
                <div className="surface-card rounded-xl p-5">
                  <p className="font-display text-2xl font-bold text-cinova-text">7 Days</p>
                  <p className="mt-1.5 text-xs leading-relaxed text-cinova-secondary-text">
                    Replay uploaded room videos for a week after closing, with saved Watch History.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SIX CORE FEATURES */}
      <section
        id="features"
        className="scroll-mt-20 border-t border-cinova-border bg-cinova-bg py-14 sm:py-20"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="mb-10 max-w-2xl">
            <p className="text-xs font-medium uppercase tracking-[0.18em] text-cinova-gold-text">
              Features
            </p>
            <h2 className="font-display mt-1.5 text-2xl font-semibold tracking-tight text-cinova-text sm:text-3xl">
              Everything needed for an effortless watch night.
            </h2>
          </div>

          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, desc }) => (
              <div
                key={title}
                className="surface-card flex h-full flex-col rounded-xl p-6"
              >
                <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-lg border border-cinova-border bg-cinova-secondary text-cinova-gold-text">
                  <Icon className="h-5 w-5" strokeWidth={1.75} />
                </div>
                <h3 className="font-display text-base font-semibold text-cinova-text">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-cinova-secondary-text">{desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* PLAYBACK OPTIONS */}
      <section id="playback" className="scroll-mt-20 mx-auto max-w-7xl px-4 pb-16 sm:px-6 sm:pb-20">
        <StreamingPlatformHub mode="showcase" />
      </section>

      {/* HOW IT WORKS + FINAL CTA */}
      <section
        id="how-it-works"
        className="scroll-mt-20 border-t border-cinova-border bg-cinova-secondary pt-14 pb-6 sm:pt-20"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="mb-10 max-w-2xl">
            <p className="text-xs font-medium uppercase tracking-[0.18em] text-cinova-gold-text">
              How It Works
            </p>
            <h2 className="font-display mt-1.5 text-2xl font-semibold tracking-tight text-cinova-text sm:text-3xl">
              Start a screening in seconds.
            </h2>
          </div>

          <div className="mb-14 grid gap-5 md:grid-cols-3">
            {STEPS.map((item) => (
              <div key={item.step} className="surface-card flex h-full flex-col rounded-xl p-6">
                <span className="font-mono text-xs font-semibold tracking-widest text-cinova-gold-text">
                  {item.step}
                </span>
                <h3 className="font-display mt-3 text-base font-semibold text-cinova-text">
                  {item.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-cinova-secondary-text">
                  {item.desc}
                </p>
              </div>
            ))}
          </div>

          <div className="surface-card rounded-xl p-7 sm:p-10">
            <div className="flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
              <div className="max-w-xl">
                <h2 className="font-display text-2xl font-semibold tracking-tight text-cinova-text sm:text-3xl">
                  Ready for tonight’s screening?
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-cinova-secondary-text">
                  Create your account and invite friends into a synchronized watch room.
                </p>
              </div>

              <Link
                to={user ? '/dashboard' : '/register'}
                className="btn-primary inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-2 rounded-lg px-6 py-2.5 text-sm font-semibold sm:w-auto"
              >
                <span>{user ? 'Open Dashboard' : 'Create Free Account'}</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
