import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  Globe,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  Search,
  Users,
  X,
} from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import UserAvatar from '../components/UserAvatar';

const ROOM_CATEGORIES = [
  'All',
  'Movies',
  'Music',
  'Anime',
  'Gaming',
  'Trailers',
  'Comedy',
  'Study',
  'Other',
];

export default function PublicRoomsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [rooms, setRooms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [joiningRoomId, setJoiningRoomId] = useState(null);
  const [joinError, setJoinError] = useState('');

  const fetchPublicRooms = useCallback(
    async ({ silent = false } = {}) => {
      if (silent) setRefreshing(true);
      else setLoading(true);
      setError('');

      try {
        const params = {};
        if (searchQuery.trim()) params.q = searchQuery.trim();
        if (selectedCategory !== 'All') params.category = selectedCategory;
        const { data } = await api.get('/rooms/public', { params });
        setRooms(Array.isArray(data?.rooms) ? data.rooms : []);
      } catch (err) {
        if (err.response?.status === 401) {
          navigate('/login', { state: { from: '/rooms' }, replace: true });
          return;
        }
        setError('Unable to load public rooms right now. Please try again.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [searchQuery, selectedCategory, navigate]
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchPublicRooms();
    }, 200);
    return () => clearTimeout(timer);
  }, [fetchPublicRooms]);

  const handleJoinPublicRoom = async (room) => {
    if (!user) {
      navigate('/login', { state: { from: '/rooms' } });
      return;
    }

    setJoinError('');
    setJoiningRoomId(room.id);
    try {
      const { data } = await api.post(`/rooms/${room.id}/join-public`);
      navigate(`/room/${data.room.id}`);
    } catch (err) {
      setJoinError(
        err.response?.data?.message || 'Unable to join this room right now. Please try again.'
      );
      if (err.response?.data?.code === 'ROOM_FULL') {
        fetchPublicRooms({ silent: true });
      }
    } finally {
      setJoiningRoomId(null);
    }
  };

  return (
    <div className="min-h-full overflow-x-clip bg-[#070B14] text-white">
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        {/* Header */}
        <header className="mb-6 rounded-2xl border border-[#263449] bg-[#101827] p-5 sm:p-7">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-[#008CFF]/50 bg-[#0B1A33] px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-[#00D4FF]">
                <Globe className="h-3.5 w-3.5" />
                Live Community Lobby
              </div>
              <h1 className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
                Public Watch <span className="text-[#00D4FF]">Rooms</span>
              </h1>
              <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-[#A1AAB8]">
                Discover open watch parties hosted by the Cinova community — no room code needed.
                Public rooms use synchronized YouTube playback with host-controlled timelines.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => fetchPublicRooms({ silent: true })}
                disabled={refreshing}
                className="btn-secondary inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-60"
              >
                <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
                Refresh
              </button>
              <Link
                to={user ? '/dashboard' : '/register'}
                className="btn-primary inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-5 py-2 text-xs font-bold"
              >
                <Plus className="h-4 w-4" />
                {user ? 'Host a Room' : 'Sign Up to Host'}
              </Link>
            </div>
          </div>

          {/* Search & Category Filters */}
          <div className="mt-5 flex flex-col gap-3 border-t border-[#1B263B] pt-5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A1AAB8]" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search public rooms by name, topic, or host..."
                aria-label="Search public rooms"
                className="input-field min-h-[44px] w-full rounded-xl py-2.5 pl-10 pr-10 text-sm"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-[#A1AAB8] hover:bg-[#131D2D] hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <div className="flex gap-2 overflow-x-auto pb-1">
              {ROOM_CATEGORIES.map((cat) => {
                const active = selectedCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={`min-h-[38px] shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                      active
                        ? 'border-[#008CFF] bg-[#008CFF] text-white'
                        : 'border-[#263449] bg-[#050B18] text-[#A1AAB8] hover:border-[#008CFF] hover:text-white'
                    }`}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>
          </div>
        </header>

        {/* Errors */}
        {(error || joinError) && (
          <div
            role="alert"
            className="mb-5 flex items-center justify-between gap-3 rounded-xl border border-red-500/45 bg-[#1c090c] px-4 py-3 text-xs text-red-200 sm:text-sm"
          >
            <span className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
              {joinError || error}
            </span>
            {joinError && (
              <button
                type="button"
                onClick={() => setJoinError('')}
                aria-label="Dismiss error"
                className="rounded-lg p-1.5 text-red-300 hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        )}

        {/* Room Grid */}
        {loading ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div
                key={i}
                className="h-64 animate-pulse rounded-2xl border border-[#1B263B] bg-[#101827]"
              />
            ))}
          </div>
        ) : rooms.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#263449] bg-[#101827] px-6 py-14 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[#263449] bg-[#131D2D] text-[#00B7FF]">
              <Globe className="h-6 w-6" />
            </div>
            <h2 className="font-display mt-4 text-lg font-bold text-white">
              {searchQuery || selectedCategory !== 'All'
                ? 'No matching public rooms'
                : 'No live public rooms right now'}
            </h2>
            <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-[#A1AAB8] sm:text-sm">
              {searchQuery || selectedCategory !== 'All'
                ? 'Try clearing your search or picking another category.'
                : 'Be the first to open a public watch party and invite the community to join in.'}
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              {(searchQuery || selectedCategory !== 'All') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSelectedCategory('All');
                  }}
                  className="btn-secondary min-h-[44px] rounded-xl px-5 py-2.5 text-xs font-semibold"
                >
                  Clear Filters
                </button>
              )}
              <Link
                to={user ? '/dashboard' : '/register'}
                className="btn-primary inline-flex min-h-[44px] items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-bold"
              >
                <Plus className="h-4 w-4" />
                {user ? 'Create Public Room' : 'Create Free Account'}
              </Link>
            </div>
          </div>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {rooms.map((room) => {
              const isAlreadyMember = room.my_membership_status === 'active';
              const isJoining = joiningRoomId === room.id;

              return (
                <article
                  key={room.id}
                  className="flex flex-col overflow-hidden rounded-2xl border border-[#263449] bg-[#101827] transition-colors hover:border-[#008CFF]"
                >
                  {/* Thumbnail / Media Header */}
                  <div className="relative aspect-video w-full overflow-hidden bg-[#050B18]">
                    {room.media_thumbnail ? (
                      <img
                        src={room.media_thumbnail}
                        alt={room.media_title || room.title}
                        loading="lazy"
                        className="h-full w-full object-cover opacity-85"
                      />
                    ) : (
                      <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#0B1A33] via-[#070B14] to-[#101827] p-4 text-center">
                        <Globe className="h-8 w-8 text-[#00B7FF]/80" />
                        <span className="text-xs font-medium text-[#A1AAB8]">
                          Public Watch Room
                        </span>
                      </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-[#050B18]/90 via-transparent to-[#050B18]/30" />

                    {/* Top badges */}
                    <div className="absolute left-3 right-3 top-3 flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                          room.is_full
                            ? 'border-amber-500/50 bg-[#291b06]/95 text-amber-200'
                            : 'border-emerald-500/50 bg-[#071f17]/95 text-emerald-300'
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            room.is_full ? 'bg-amber-400' : 'bg-emerald-400'
                          }`}
                        />
                        {room.is_full ? 'Full' : 'Open'}
                      </span>

                      {room.category && (
                        <span className="rounded-full border border-[#263449] bg-[#050B18]/90 px-2.5 py-0.5 text-[10px] font-semibold text-[#D6DEEB]">
                          {room.category}
                        </span>
                      )}
                    </div>

                    {/* Bottom media caption */}
                    <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between gap-2 text-[11px] text-white">
                      <span className="truncate font-medium">
                        {room.media_title || 'Waiting for host to pick a video'}
                      </span>
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#263449] bg-[#050B18]/90 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#00D4FF]">
                        <Users className="h-3 w-3" />
                        {room.active_member_count} in room
                      </span>
                    </div>
                  </div>

                  {/* Card Body */}
                  <div className="flex flex-1 flex-col justify-between p-4 sm:p-5">
                    <div>
                      <h2 className="font-display line-clamp-1 text-base font-bold text-white">
                        {room.title}
                      </h2>
                      {room.description && (
                        <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[#A1AAB8]">
                          {room.description}
                        </p>
                      )}

                      <div className="mt-3 flex items-center gap-2.5">
                        <UserAvatar
                          src={room.creator_avatar}
                          name={room.creator_name}
                          sizeClass="h-7 w-7"
                          textClass="text-[10px]"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-white">
                            {room.creator_name}
                          </p>
                          <p className="text-[10px] text-[#94A3B8]">Room Host</p>
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 border-t border-[#1B263B] pt-3.5">
                      <button
                        type="button"
                        disabled={isJoining || (room.is_full && !isAlreadyMember)}
                        onClick={() => handleJoinPublicRoom(room)}
                        className={`inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-55 ${
                          isAlreadyMember
                            ? 'btn-secondary border-[#008CFF] text-[#00D4FF]'
                            : 'btn-primary'
                        }`}
                      >
                        {isJoining ? (
                          <>
                            <Loader2 className="h-4 w-4 animate-spin" />
                            Joining...
                          </>
                        ) : isAlreadyMember ? (
                          <>
                            <Play className="h-3.5 w-3.5 fill-current" />
                            Enter Room
                          </>
                        ) : room.is_full ? (
                          'Room Full'
                        ) : !user ? (
                          'Sign In to Join'
                        ) : (
                          <>
                            <Play className="h-3.5 w-3.5 fill-current" />
                            Join Room
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
