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
import { getRoomCoverFallback } from '../assets/images';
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
    <div className="min-h-full overflow-x-clip bg-cinova-bg text-cinova-text">
      <div className="mx-auto max-w-7xl px-4 py-7 sm:px-6 sm:py-9">
        {/* Header */}
        <header className="surface-card mb-7 rounded-xl p-5 sm:p-7">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <p className="inline-flex items-center gap-1.5 text-xs font-medium uppercase tracking-[0.18em] text-cinova-gold-text">
                <Globe className="h-3.5 w-3.5" strokeWidth={1.75} />
                Community Lobby
              </p>
              <h1 className="font-display mt-1.5 text-2xl font-semibold tracking-tight text-cinova-text sm:text-3xl">
                Explore Watch Rooms
              </h1>
              <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-cinova-secondary-text">
                Join open watch parties hosted by the community — synchronized YouTube playback
                with host-controlled timelines.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => fetchPublicRooms({ silent: true })}
                disabled={refreshing}
                className="btn-secondary inline-flex min-h-[40px] items-center justify-center gap-2 rounded-lg px-4 py-2 text-xs font-medium disabled:opacity-60"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                Refresh
              </button>
              <Link
                to={user ? '/dashboard' : '/register'}
                className="btn-primary inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold"
              >
                <Plus className="h-4 w-4" />
                {user ? 'Host a Room' : 'Sign Up to Host'}
              </Link>
            </div>
          </div>

          {/* Search & Category Filters */}
          <div className="mt-5 flex flex-col gap-3.5 border-t border-cinova-border pt-5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-cinova-muted" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search rooms by name, topic, or host..."
                aria-label="Search public rooms"
                className="input-field min-h-[42px] w-full rounded-lg py-2.5 pl-10 pr-10 text-sm"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-cinova-muted hover:bg-cinova-elevated hover:text-cinova-text"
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
                    className={`min-h-[34px] shrink-0 rounded-full border px-3.5 py-1 text-xs font-medium transition-colors ${
                      active
                        ? 'border-cinova-gold bg-cinova-gold text-cinova-on-gold'
                        : 'border-cinova-border bg-cinova-secondary text-cinova-secondary-text hover:border-cinova-gold hover:text-cinova-text'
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
            className="badge-danger mb-5 flex items-center justify-between gap-3 rounded-lg px-4 py-3 text-xs sm:text-sm"
          >
            <span className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {joinError || error}
            </span>
            {joinError && (
              <button
                type="button"
                onClick={() => setJoinError('')}
                aria-label="Dismiss error"
                className="rounded p-1 hover:opacity-80"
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
                className="h-72 animate-pulse rounded-xl border border-cinova-border bg-cinova-card"
              />
            ))}
          </div>
        ) : rooms.length === 0 ? (
          <div className="surface-card rounded-xl border-dashed px-6 py-16 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-cinova-border bg-cinova-secondary text-cinova-gold-text">
              <Globe className="h-5 w-5" strokeWidth={1.75} />
            </div>
            <h2 className="font-display mt-4 text-lg font-semibold text-cinova-text">
              {searchQuery || selectedCategory !== 'All'
                ? 'No matching public rooms'
                : 'No live public rooms right now'}
            </h2>
            <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-cinova-secondary-text sm:text-sm">
              {searchQuery || selectedCategory !== 'All'
                ? 'Try clearing your search or picking another category.'
                : 'Be the first to open a public watch room for the community.'}
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              {(searchQuery || selectedCategory !== 'All') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSelectedCategory('All');
                  }}
                  className="btn-secondary min-h-[40px] rounded-lg px-4 py-2 text-xs font-medium"
                >
                  Clear Filters
                </button>
              )}
              <Link
                to={user ? '/dashboard' : '/register'}
                className="btn-primary inline-flex min-h-[40px] items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold"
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
              const coverSrc =
                room.media_thumbnail || getRoomCoverFallback(room.category, room.id);

              return (
                <article
                  key={room.id}
                  className="surface-card surface-card-hover flex flex-col overflow-hidden rounded-xl"
                >
                  {/* Thumbnail */}
                  <div className="relative aspect-video w-full overflow-hidden bg-black">
                    <img
                      src={coverSrc}
                      alt={room.media_title || room.title}
                      loading="lazy"
                      className="h-full w-full object-cover transition-transform duration-300 hover:scale-[1.02]"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/25" />

                    {/* Top badges */}
                    <div className="absolute left-3 right-3 top-3 flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider backdrop-blur-xs ${
                          room.is_full
                            ? 'border-[#D4B06A]/50 bg-[#101010]/85 text-[#D4B06A]'
                            : 'border-[#6FAE89]/50 bg-[#101010]/85 text-[#6FAE89]'
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            room.is_full ? 'bg-[#D4B06A]' : 'bg-[#6FAE89]'
                          }`}
                        />
                        {room.is_full ? 'Full' : 'Open'}
                      </span>

                      {room.category && (
                        <span className="rounded-full border border-white/15 bg-[#101010]/80 px-2.5 py-0.5 text-[10px] font-medium text-[#F5F3EE]">
                          {room.category}
                        </span>
                      )}
                    </div>

                    {/* Bottom media caption */}
                    <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between gap-2 text-[11px] text-[#F5F3EE]">
                      <span className="truncate font-medium">
                        {room.media_title || 'Waiting for host selection'}
                      </span>
                      <span className="inline-flex shrink-0 items-center gap-1 rounded border border-white/15 bg-[#101010]/85 px-2 py-0.5 font-mono text-[10px] font-medium text-[#C5A45D]">
                        <Users className="h-3 w-3" />
                        {room.active_member_count}
                      </span>
                    </div>
                  </div>

                  {/* Card Body */}
                  <div className="flex flex-1 flex-col justify-between p-4 sm:p-5">
                    <div>
                      <h2 className="font-display line-clamp-1 text-base font-semibold text-cinova-text">
                        {room.title}
                      </h2>
                      {room.description && (
                        <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-cinova-secondary-text">
                          {room.description}
                        </p>
                      )}

                      <div className="mt-3.5 flex items-center gap-2.5">
                        <UserAvatar
                          src={room.creator_avatar}
                          name={room.creator_name}
                          sizeClass="h-7 w-7"
                          textClass="text-[10px]"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-medium text-cinova-text">
                            {room.creator_name}
                          </p>
                          <p className="text-[10px] text-cinova-muted">Host</p>
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 border-t border-cinova-border pt-3.5">
                      <button
                        type="button"
                        disabled={isJoining || (room.is_full && !isAlreadyMember)}
                        onClick={() => handleJoinPublicRoom(room)}
                        className={`inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-55 ${
                          isAlreadyMember ? 'btn-secondary border-cinova-gold text-cinova-gold-text' : 'btn-primary'
                        }`}
                      >
                        {isJoining ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            Joining...
                          </>
                        ) : isAlreadyMember ? (
                          <>
                            <Play className="h-3.5 w-3.5" />
                            Enter Room
                          </>
                        ) : room.is_full ? (
                          'Room Full'
                        ) : !user ? (
                          'Sign In to Join'
                        ) : (
                          <>
                            <Play className="h-3.5 w-3.5" />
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
