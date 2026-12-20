import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Users, AlertCircle, Send, Ticket, Zap } from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import CinemaLoader from '../components/CinemaLoader';
import BrandLogo from '../components/BrandLogo';

export default function InviteJoinPage() {
  const { inviteToken } = useParams();
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();

  const [roomPreview, setRoomPreview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState('');
  const [removedInfo, setRemovedInfo] = useState(null);
  const [rejoinSent, setRejoinSent] = useState(false);

  useEffect(() => {
    const fetchInvite = async () => {
      try {
        const { data } = await api.get(`/rooms/invite/${inviteToken}`);
        setRoomPreview(data.room);
      } catch (err) {
        setError(err.response?.data?.message || 'Invalid or expired invitation link.');
      } finally {
        setLoading(false);
      }
    };
    fetchInvite();
  }, [inviteToken]);

  const handleJoin = async () => {
    if (!user) {
      navigate('/login', { state: { from: `/join/${inviteToken}` } });
      return;
    }

    setJoining(true);
    setError('');
    try {
      const { data } = await api.post('/rooms/join', { inviteToken });
      navigate(`/room/${data.room.id}`, { replace: true });
    } catch (err) {
      const resp = err.response?.data;
      if (resp?.code === 'REMOVED_REQUIRES_APPROVAL') {
        setRemovedInfo(resp);
        setRejoinSent(Boolean(resp.hasPendingRequest));
      } else {
        setError(resp?.message || 'Unable to join room.');
      }
    } finally {
      setJoining(false);
    }
  };

  const handleRequestRejoin = async () => {
    if (!removedInfo?.roomId) return;
    try {
      await api.post(`/rooms/${removedInfo.roomId}/rejoin-request`);
      setRejoinSent(true);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to send rejoin request.');
    }
  };

  if (loading || authLoading) {
    return <CinemaLoader label="Decrypting your VIP invite pass..." />;
  }

  return (
    <div className="relative flex min-h-[calc(100vh-4rem)] items-center justify-center overflow-hidden bg-[#070B14] px-4 py-12">
      <div className="surface-panel animate-scale-pop relative w-full max-w-lg overflow-hidden rounded-3xl p-8 text-center">
        <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#0066FF] via-[#008CFF] to-[#00D4FF]" />

        <div className="mb-5 flex justify-center">
          <BrandLogo size="lg" showWordmark={false} />
        </div>

        {error && !roomPreview ? (
          <>
            <h1 className="font-display text-2xl font-bold text-white">Invitation Unavailable</h1>
            <p className="mt-2 text-sm text-red-300">{error}</p>
            <div className="mt-6 flex flex-col justify-center gap-2.5 sm:flex-row">
              <Link
                to={user ? '/dashboard' : '/'}
                className="btn-secondary inline-flex min-h-[44px] items-center justify-center rounded-xl px-6 py-2.5 text-sm font-semibold"
              >
                {user ? 'Back to Dashboard' : 'Back to Home'}
              </Link>
              <Link
                to="/rooms"
                className="btn-primary inline-flex min-h-[44px] items-center justify-center rounded-xl px-6 py-2.5 text-sm font-bold"
              >
                Browse Public Rooms
              </Link>
            </div>
          </>
        ) : (
          <>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#263449] bg-[#131D2D] px-3.5 py-1 text-[11px] font-bold uppercase tracking-widest text-white">
              <Ticket className="h-3.5 w-3.5 text-[#00B7FF]" />
              Private Room Pass
            </span>

            <h1 className="font-display mt-3 text-2xl font-bold text-white sm:text-3xl">
              {roomPreview.title}
            </h1>
            <p className="mt-2 text-sm text-[#A1AAB8]">
              Hosted by{' '}
              <span className="font-semibold text-white">{roomPreview.creator_name}</span>
            </p>

            <div className="surface-inset mt-6 inline-flex items-center gap-2.5 rounded-full px-4 py-2 text-xs text-white">
              <Users className="h-3.5 w-3.5 text-[#00B7FF]" />
              <span className="font-medium">
                {roomPreview.active_member_count} / {roomPreview.max_members} Seats
              </span>
              <span className="text-[#718096]">•</span>
              <span className="font-mono font-bold text-[#00D4FF]">{roomPreview.room_code}</span>
            </div>

            {error && (
              <div className="mt-5 flex items-center justify-center gap-2 rounded-xl border border-red-500/40 bg-[#1c090c] p-3 text-sm text-red-200">
                <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
                <span>{error}</span>
              </div>
            )}

            {removedInfo ? (
              <div className="mt-6 rounded-2xl border border-[#008CFF]/60 bg-[#0B1A33] p-4 text-sm text-white">
                <p>{removedInfo.message}</p>
                {rejoinSent ? (
                  <p className="mt-2 font-semibold text-emerald-300">
                    Rejoin request sent! Waiting for host approval.
                  </p>
                ) : (
                  <button
                    onClick={handleRequestRejoin}
                    className="btn-secondary mt-3 inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold"
                  >
                    <Send className="h-3.5 w-3.5" />
                    Request Host Approval
                  </button>
                )}
              </div>
            ) : roomPreview.status !== 'active' ? (
              <p className="mt-6 rounded-2xl border border-[#263449] bg-[#101827] p-3.5 text-sm text-[#A1AAB8]">
                This room is {roomPreview.status} and is no longer accepting joins.
              </p>
            ) : (
              <div className="mt-7 flex flex-col gap-3">
                <button
                  onClick={handleJoin}
                  disabled={joining}
                  className="btn-primary inline-flex w-full items-center justify-center gap-2 rounded-xl py-3.5 text-sm font-bold disabled:opacity-60"
                >
                  <Zap className="h-4 w-4 fill-current text-white" />
                  {!user
                    ? 'Sign In to Join Room'
                    : joining
                    ? 'Joining Room...'
                    : 'Join Watching Room'}
                </button>
                {!user && (
                  <Link
                    to="/register"
                    state={{ from: `/join/${inviteToken}` }}
                    className="text-xs font-medium text-[#A1AAB8] transition hover:text-white"
                  >
                    Need an account? Register here
                  </Link>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
