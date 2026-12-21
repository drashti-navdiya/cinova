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
  Zap,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { CINEMA_IMAGES } from '../assets/images';
import StreamingPlatformHub from '../components/StreamingPlatformHub';

const FEATURES = [
  {
    icon: Play,
    title: 'Frame-Locked Sync',
    desc: 'Play, pause, and seek stay synchronized across every screen in real time with member readiness indicators.',
  },
  {
    icon: Users,
    title: '5-Seat Squad Rooms',
    desc: 'Host private invite-only watch rooms for unlimited participants using unique room codes or direct invite links.',
  },
  {
    icon: MessageSquare,
    title: 'Live Reaction Chatboard',
    desc: 'Send instant messages, quick emoji reactions, and stay in sync with room join and status updates beside the video.',
  },
  {
    icon: Film,
    title: 'Any-Member Uploads',
    desc: 'Every active room member can upload supported video files directly into the shared Room Queue.',
  },
  {
    icon: History,
    title: 'Personal Watch History',
    desc: 'Track your own completed sessions and continue watching where you left off in your private history.',
  },
  {
    icon: Clock,
    title: '7-Day Replay Vault',
    desc: 'Replay uploaded room videos for 7 days after a room closes while keeping your viewing records intact.',
  },
];

const STEPS = [
  {
    step: '01',
    title: 'Create a Room',
    desc: 'Pick Private (invite/code only, unlimited viewers) or Public (open in the community lobby for YouTube watch parties).',
  },
  {
    step: '02',
    title: 'Invite or Discover',
    desc: 'Share a private room link with your friends, or let anyone join your open public room directly.',
  },
  {
    step: '03',
    title: 'Press Play & React Live',
    desc: 'Load a YouTube video (or upload your own file in Private rooms), tap Ready, and watch together with live chat and calls.',
  },
];

const PREVIEW_PARTICIPANTS = [
  { name: 'Chandu', role: 'Host', ready: true },
  { name: 'Maya', role: 'Member', ready: true },
  { name: 'Sam', role: 'Member', ready: true },
  { name: 'Riya', role: 'Member', ready: false },
];

const PREVIEW_CHAT = [
  { sender: 'Chandu', isHost: true, time: '21:14', text: 'Everyone ready for tonight’s feature?' },
  { sender: 'Maya', isHost: false, time: '21:14', text: 'Popcorn ready, zero lag on my end!' },
  { sender: 'Sam', isHost: false, time: '21:15', text: 'Pressing Play All — lock in 🍿' },
];

export default function LandingPage() {
  const { user } = useAuth();

  return (
    <div className="min-h-full overflow-x-clip bg-[#070B14] text-[#FFFFFF]">
      {/* HERO SECTION + PRODUCT PREVIEW */}
      <section className="relative isolate border-b border-[#263449] bg-[#070B14]">
        <div
          aria-hidden="true"
          className="absolute inset-0 -z-20 bg-cover bg-center bg-no-repeat opacity-25"
          style={{ backgroundImage: `url(${CINEMA_IMAGES.electricCinema})` }}
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 -z-10 bg-gradient-to-b from-[#070B14]/85 via-[#070B14]/75 to-[#070B14]"
        />

        <div className="mx-auto max-w-6xl px-4 pb-16 pt-10 sm:px-6 sm:pb-20 sm:pt-14 lg:pb-24 lg:pt-16">
          <div className="mx-auto max-w-4xl text-center">
            <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-[#263449] bg-[#101827] px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.18em] text-[#FFFFFF]">
              <Zap className="h-3.5 w-3.5 fill-current text-[#00D4FF]" />
              <span>Private &amp; Public Watch Parties</span>
            </div>

            <h1 className="font-display text-4xl font-bold leading-[1.08] tracking-tight text-[#FFFFFF] sm:text-5xl lg:text-6xl xl:text-7xl">
              Different Screens.
              <br />
              <span className="whitespace-nowrap text-[#00D4FF]">Same Madness.</span>
            </h1>

            <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-[#B0BAC9] sm:text-lg">
              Your friends. Your favorite videos. One perfectly synchronized watch party.
            </p>

            <div className="mt-8 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center sm:gap-4">
              {user ? (
                <Link
                  to="/dashboard"
                  className="btn-primary inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl px-7 py-3.5 text-sm font-bold sm:text-base"
                >
                  Open Dashboard
                  <ArrowRight className="h-4 w-4" />
                </Link>
              ) : (
                <Link
                  to="/register"
                  className="btn-primary inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl px-7 py-3.5 text-sm font-bold sm:text-base"
                >
                  <Zap className="h-4 w-4 fill-current text-[#FFFFFF]" />
                  Press Play Free
                  <ArrowRight className="h-4 w-4" />
                </Link>
              )}

              <Link
                to={user ? '/rooms' : '/login'}
                state={!user ? { from: '/rooms' } : undefined}
                className="btn-secondary inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl px-7 py-3.5 text-sm font-semibold sm:text-base"
              >
                {user ? 'Browse Public Rooms' : 'Sign In for Public Rooms'}
              </Link>
            </div>

            {!user && (
              <p className="mt-3 text-xs text-[#B0BAC9]">
                Already have an account?{' '}
                <Link
                  to="/login"
                  className="inline-flex min-h-[44px] items-center px-1.5 font-semibold text-[#00B7FF] underline-offset-4 hover:underline"
                >
                  Sign In
                </Link>
              </p>
            )}
          </div>

          {/* PROMINENT PRODUCT PREVIEW — Real CINOVA Watch Room Layout */}
          <div className="mx-auto mt-10 max-w-6xl rounded-2xl border border-[#263449] bg-[#101827] p-3 sm:mt-12 sm:p-5">
            <div className="mb-2.5 flex items-center justify-between px-1 text-[11px] font-semibold uppercase tracking-widest text-[#8896AB]">
              <span>Watch Room Preview</span>
              <span className="rounded-full border border-[#263449] bg-[#050B18] px-2.5 py-0.5 text-[10px]">
                Interactive inside rooms
              </span>
            </div>
            {/* Mock Watch Room Top Header Bar */}
            <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#263449] bg-[#050B18] px-4 py-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="font-display text-sm font-bold text-[#FFFFFF] sm:text-base">
                  Midnight Sci-Fi Marathon
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/45 bg-[#071f17] px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  <Radio className="h-3 w-3" />
                  Synced Live
                </span>
                <span className="inline-flex items-center gap-1 rounded-lg border border-[#263449] bg-[#131D2D] px-2 py-0.5 text-[11px] text-[#A1AAB8]">
                  <Crown className="h-3 w-3 text-[#00B7FF]" />
                  Host: <strong className="text-[#FFFFFF]">Chandu</strong>
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#263449] bg-[#131D2D] px-2.5 py-1 font-medium text-[#FFFFFF]">
                  <Users className="h-3 w-3 text-[#00B7FF]" />
                  18 joined · 14 online
                </span>
                <span className="rounded-lg border border-[#263449] bg-[#131D2D] px-2.5 py-1 font-mono font-bold text-[#00D4FF]">
                  ROOM: CNVA-8F2K
                </span>
              </div>
            </div>

            <div className="grid gap-4 lg:grid-cols-12">
              {/* Left: 16:9 Theater Player + Controls + Readiness */}
              <div className="space-y-3 lg:col-span-8">
                <div className="overflow-hidden rounded-xl border border-[#263449] bg-black">
                  {/* Top Media Strip */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#263449] bg-[#050B18] px-3.5 py-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <Film className="h-3.5 w-3.5 shrink-0 text-[#00B7FF]" />
                      <span className="truncate font-semibold text-[#FFFFFF]">
                        interstellar-trailer-cut.mp4
                      </span>
                    </div>
                    <span className="inline-flex items-center gap-1.5 text-[11px] text-[#A1AAB8]">
                      <Wifi className="h-3 w-3 text-emerald-400" />
                      Real-Time Live Sync
                    </span>
                  </div>

                  {/* 16:9 Screening Frame */}
                  <div className="relative aspect-video w-full overflow-hidden bg-black">
                    <img
                      src={CINEMA_IMAGES.neonTheater}
                      alt="CINOVA Watch Room synchronized video player preview"
                      className="h-full w-full object-cover opacity-75"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#050B18] via-[#050B18]/35 to-[#050B18]/60" />

                    {/* Center Play Control Preview */}
                    <div className="absolute inset-0 flex flex-col items-center justify-center p-4 text-center">
                      <div className="flex h-14 w-14 items-center justify-center rounded-full border border-[#008CFF] bg-[#101827] text-[#FFFFFF] sm:h-16 sm:w-16">
                        <Pause className="h-6 w-6 fill-current text-[#00D4FF]" />
                      </div>
                      <p className="font-display mt-3 text-sm font-bold text-[#FFFFFF] sm:text-base">
                        Synced Theater Playback
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#A1AAB8]">
                        Play, Pause &amp; Seek reflected across every member screen
                      </p>
                    </div>

                    {/* Bottom Synchronized Controls Preview */}
                    <div className="absolute inset-x-0 bottom-0 border-t border-[#263449] bg-[#050B18]/95 px-3 py-2.5 sm:px-4">
                      <div className="mb-2 flex items-center gap-2.5 font-mono text-[11px]">
                        <span className="text-[#FFFFFF]">00:42:18</span>
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#1B263B]">
                          <div className="h-full w-2/5 rounded-full bg-gradient-to-r from-[#0066FF] via-[#008CFF] to-[#00D4FF]" />
                        </div>
                        <span className="text-[#A1AAB8]">01:48:00</span>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <div className="flex items-center gap-1.5">
                          <span className="inline-flex items-center gap-1 rounded-lg bg-gradient-to-r from-[#0066FF] via-[#008CFF] to-[#00D4FF] px-2.5 py-1 font-bold text-[#FFFFFF]">
                            <Pause className="h-3 w-3 fill-current" />
                            Pause All
                          </span>
                          <span className="hidden items-center gap-1 rounded-lg border border-[#263449] bg-[#131D2D] px-2 py-1 font-semibold text-[#FFFFFF] sm:inline-flex">
                            <Rewind className="h-3 w-3 text-[#00B7FF]" />
                            -10s
                          </span>
                          <span className="hidden items-center gap-1 rounded-lg border border-[#263449] bg-[#131D2D] px-2 py-1 font-semibold text-[#FFFFFF] sm:inline-flex">
                            +10s
                            <FastForward className="h-3 w-3 text-[#00B7FF]" />
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-lg border border-[#263449] bg-[#131D2D] px-2 py-1 font-semibold text-[#FFFFFF]">
                            <RefreshCw className="h-3 w-3 text-[#00B7FF]" />
                            Sync
                          </span>
                          <Volume2 className="ml-1 hidden h-3.5 w-3.5 text-[#A1AAB8] sm:block" />
                        </div>

                        <div className="flex items-center gap-1.5">
                          <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/45 bg-[#071f17] px-2 py-1 font-semibold text-emerald-300">
                            <CheckCircle2 className="h-3 w-3" />
                            I&apos;m Ready
                          </span>
                          <span className="inline-flex items-center justify-center rounded-lg border border-[#263449] bg-[#131D2D] p-1 text-[#FFFFFF]">
                            <Maximize className="h-3.5 w-3.5" />
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Participants & Readiness Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#263449] bg-[#050B18] px-3.5 py-2.5">
                  <span className="text-xs font-semibold text-[#A1AAB8]">
                    Squad Readiness: <strong className="text-[#FFFFFF]">3 of 4</strong> ready
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {PREVIEW_PARTICIPANTS.map((p) => (
                      <span
                        key={p.name}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                          p.ready
                            ? 'border-emerald-500/45 bg-[#071f17] text-emerald-300'
                            : 'border-[#263449] bg-[#131D2D] text-[#A1AAB8]'
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            p.ready ? 'bg-emerald-400' : 'bg-[#718096]'
                          }`}
                        />
                        {p.name}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              {/* Right: Squad Comms Live Chat Preview */}
              <div className="flex flex-col justify-between overflow-hidden rounded-xl border border-[#263449] bg-[#050B18] lg:col-span-4">
                <div>
                  <div className="flex items-center justify-between border-b border-[#263449] bg-[#101827] px-3.5 py-2.5">
                    <div className="flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full bg-emerald-400" />
                      <span className="font-display text-xs font-bold text-[#FFFFFF]">
                        Squad Comms
                      </span>
                    </div>
                    <span className="rounded-md border border-[#263449] bg-[#131D2D] px-2 py-0.5 text-[10px] font-semibold text-[#00D4FF]">
                      Chatboard · 14 online
                    </span>
                  </div>

                  <div className="space-y-3 p-3.5 text-xs">
                    {PREVIEW_CHAT.map((msg, idx) => (
                      <div key={idx} className="space-y-1">
                        <div className="flex items-center gap-1.5 text-[10px]">
                          <span className="font-semibold text-[#FFFFFF]">{msg.sender}</span>
                          {msg.isHost && (
                            <span className="rounded border border-[#008CFF] bg-[#0B1A33] px-1 py-0.5 text-[9px] font-bold text-[#00D4FF]">
                              Host
                            </span>
                          )}
                          <span className="font-mono text-[#718096]">{msg.time}</span>
                        </div>
                        <div
                          className={`rounded-xl border px-3 py-2 text-xs leading-relaxed text-[#FFFFFF] ${
                            msg.isHost
                              ? 'border-[#008CFF] bg-[#008CFF]'
                              : 'border-[#263449] bg-[#131D2D]'
                          }`}
                        >
                          {msg.text}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="border-t border-[#263449] bg-[#101827] p-3">
                  <div className="mb-2 flex items-center gap-1.5">
                    {['🔥', '😂', '😱', '❤️', '🍿'].map((emoji) => (
                      <span
                        key={emoji}
                        className="rounded-md border border-[#263449] bg-[#131D2D] px-2 py-0.5 text-xs"
                      >
                        {emoji}
                      </span>
                    ))}
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex-1 rounded-lg border border-[#263449] bg-[#050B18] px-3 py-2 text-[11px] text-[#718096]">
                      Message the squad...
                    </span>
                    <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#008CFF] text-[#FFFFFF]">
                      <Send className="h-3.5 w-3.5" />
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* WHY CINOVA / IRL DISTANCE SECTION */}
      <section
        id="about"
        className="scroll-mt-20 mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20"
      >
        <div className="grid items-center gap-8 lg:grid-cols-12 lg:gap-12">
          <div className="lg:col-span-6">
            <div className="overflow-hidden rounded-2xl border border-[#263449] bg-[#101827] p-2.5">
              <div className="relative overflow-hidden rounded-xl">
                <img
                  src={CINEMA_IMAGES.watchTogetherSplit}
                  alt="Friends watching together across separate screens with CINOVA synchronization"
                  className="aspect-[16/11] w-full object-cover object-center"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#070B14]/90 via-transparent to-transparent" />

                <div className="absolute bottom-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#263449] bg-[#101827] px-4 py-3">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#263449] bg-[#131D2D] text-[#00B7FF]">
                      <Zap className="h-4 w-4 fill-current" />
                    </span>
                    <div>
                      <p className="text-xs font-bold text-[#FFFFFF]">
                        Same Frame. Separate Couches.
                      </p>
                      <p className="text-[11px] text-[#A1AAB8]">
                        Direct playback sync without blurry screen-shares
                      </p>
                    </div>
                  </div>
                  <span className="rounded-full border border-[#008CFF] bg-[#0B1A33] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[#00D4FF]">
                    Live Sync
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-5 lg:col-span-6">
            <span className="inline-flex items-center gap-2 rounded-full border border-[#263449] bg-[#101827] px-3.5 py-1 text-[11px] font-bold uppercase tracking-widest text-[#00B7FF]">
              Why CINOVA
            </span>

            <h2 className="font-display text-3xl font-bold tracking-tight text-[#FFFFFF] sm:text-4xl">
              IRL Distance.{' '}
              <span className="text-[#00D4FF]">Zero Digital Distance.</span>
            </h2>

            <p className="text-sm leading-relaxed text-[#B0BAC9] sm:text-base">
              Screen-sharing compresses quality and drifts audio out of sync. CINOVA plays uploaded
              videos and embedded YouTube streams directly in each viewer’s room while keeping
              play, pause, and seek aligned in real time.
            </p>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-2xl border border-[#263449] bg-[#101827] p-5 transition-colors hover:border-[#008CFF]">
                <p className="font-display text-2xl font-extrabold text-[#00D4FF]">Unlimited</p>
                <p className="mt-1.5 text-xs leading-relaxed text-[#A1AAB8]">
                  Unlimited viewers in watch rooms with up to 5 uploaded videos per group playlist.
                </p>
              </div>
              <div className="rounded-2xl border border-[#263449] bg-[#101827] p-5 transition-colors hover:border-[#008CFF]">
                <p className="font-display text-2xl font-extrabold text-[#FFFFFF]">7 Days</p>
                <p className="mt-1.5 text-xs leading-relaxed text-[#A1AAB8]">
                  Replay Vault retention for uploaded videos after a room closes, plus personal
                  Watch History.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SIX CORE FEATURES */}
      <section
        id="features"
        className="scroll-mt-20 border-t border-[#263449] bg-[#070B14] py-16 sm:py-20"
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="mx-auto mb-12 max-w-2xl text-center">
            <p className="font-mono text-xs font-bold uppercase tracking-[0.22em] text-[#00B7FF]">
              Built For Watch Parties
            </p>
            <h2 className="font-display mt-2 text-3xl font-bold tracking-tight text-[#FFFFFF] sm:text-4xl">
              Everything Your Squad Needs to Watch Together
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[#A1AAB8] sm:text-base">
              Crisp playback, real-time room controls, and personal viewing progress designed around
              private groups.
            </p>
          </div>

          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, desc }) => (
              <div
                key={title}
                className="flex h-full flex-col rounded-2xl border border-[#263449] bg-[#101827] p-6 transition-colors hover:border-[#008CFF]"
              >
                <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-xl border border-[#263449] bg-[#131D2D] text-[#00B7FF]">
                  <Icon className="h-6 w-6" />
                </div>
                <h3 className="font-display text-lg font-bold text-[#FFFFFF]">{title}</h3>
                <p className="mt-2.5 text-sm leading-relaxed text-[#A1AAB8]">{desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* PLAYBACK OPTIONS — CHOOSE HOW YOU WANT TO WATCH */}
      <section id="playback" className="scroll-mt-20 mx-auto max-w-6xl px-4 pb-16 sm:px-6 sm:pb-20">
        <StreamingPlatformHub mode="showcase" />
      </section>

      {/* HOW IT WORKS + FINAL CTA */}
      <section
        id="how-it-works"
        className="scroll-mt-20 border-t border-[#263449] bg-[#070B14] pt-16 sm:pt-20"
      >
        <div className="mx-auto max-w-6xl px-4 pb-6 sm:px-6">
          <div className="mx-auto mb-10 max-w-2xl text-center">
            <p className="font-mono text-xs font-bold uppercase tracking-[0.22em] text-[#00B7FF]">
              How It Works
            </p>
            <h2 className="font-display mt-2 text-3xl font-bold tracking-tight text-[#FFFFFF] sm:text-4xl">
              Press Play. Bring Your People.
            </h2>
          </div>

          <div className="mb-14 grid gap-5 md:grid-cols-3">
            {STEPS.map((item) => (
              <div
                key={item.step}
                className="flex h-full flex-col rounded-2xl border border-[#263449] bg-[#101827] p-6 transition-colors hover:border-[#008CFF]"
              >
                <span className="inline-flex w-fit items-center rounded-lg border border-[#263449] bg-[#131D2D] px-2.5 py-1 font-mono text-xs font-bold tracking-widest text-[#00D4FF]">
                  STEP {item.step}
                </span>
                <h3 className="font-display mt-4 text-lg font-bold text-[#FFFFFF]">
                  {item.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[#A1AAB8]">{item.desc}</p>
              </div>
            ))}
          </div>

          {/* FINAL CTA */}
          <div className="rounded-2xl border border-[#263449] bg-[#101827] p-7 sm:p-10 lg:p-12">
            <div className="flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
              <div className="max-w-xl">
                <p className="font-mono text-xs font-bold uppercase tracking-[0.22em] text-[#00B7FF]">
                  Ready To Watch
                </p>
                <h2 className="font-display mt-2 text-2xl font-bold tracking-tight text-[#FFFFFF] sm:text-3xl">
                  Less Scrolling. More Watching Together.
                </h2>
                <p className="mt-2.5 text-sm leading-relaxed text-[#A1AAB8] sm:text-base">
                  Create your free CINOVA account and launch your private sync theater.
                </p>
              </div>

              <Link
                to={user ? '/dashboard' : '/register'}
                className="btn-primary inline-flex min-h-[46px] w-full shrink-0 items-center justify-center gap-2 rounded-xl px-7 py-3.5 text-sm font-bold sm:w-auto"
              >
                <span>{user ? 'Open Dashboard' : 'Start Watching Free'}</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
