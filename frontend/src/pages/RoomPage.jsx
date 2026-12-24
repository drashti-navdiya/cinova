import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowDown,
  ArrowLeft,
  BarChart3,
  Check,
  CheckCheck,
  CornerUpLeft,
  Globe,
  Loader2,
  Lock,
  Maximize,
  Minimize,
  Pause,
  Power,
  Share2,
  SmilePlus,
  Trash2,
  UserCheck,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import AssetSvgIcon from '../components/AssetSvgIcon';
import api, { fetchSignedVideoStreamUrl } from '../services/api';
import { getSocket } from '../services/socket';
import { useAuth } from '../context/AuthContext';
import { useBuddies } from '../context/BuddyContext';
import { ACTIVE_CALL_STATES, useCall } from '../context/CallContext';
import {
  formatDuration,
  formatFileSize,
  formatLastSeen,
  formatTimeOnly,
  getInitials,
} from '../utils/format';
import CinemaLoader from '../components/CinemaLoader';
import FullscreenCompanionOverlay from '../components/FullscreenCompanionOverlay';
import VideoOverlayControls from '../components/VideoOverlayControls';
import YouTubeSyncPlayer from '../components/YouTubeSyncPlayer';
import PlayerSyncBadge, { resolvePlaybackSyncStatus } from '../components/PlayerSyncBadge';
import StreamingPlatformHub from '../components/StreamingPlatformHub';
import PlatformLogo from '../components/PlatformLogo';
import VideoUploadForm from '../components/VideoUploadForm';
import ShareRoomModal from '../components/ShareRoomModal';
import LivePollsPanel from '../components/LivePollsPanel';
import SharedPlaylistPanel from '../components/SharedPlaylistPanel';
import { PresenceDot, PresenceStatusPill, PresenceToggleControl } from '../components/PresenceBadge';
import { extractVideoMetadataAndThumbnail } from '../utils/videoThumbnail';
import { PLATFORM_BY_ID } from '../utils/streamingPlatforms';
import { useFullscreenPlayer } from '../hooks/useFullscreenPlayer';
import { copyToClipboard } from '../utils/clipboard';

const REACTION_EMOJIS = ['❤️', '😂', '👍', '😮', '😢', '🔥'];

function RoomActionConfirmModal({
  open,
  title,
  description,
  cancelLabel,
  confirmLabel,
  submittingLabel,
  submitting,
  danger = false,
  icon: Icon,
  svgName = '',
  onCancel,
  onConfirm,
}) {
  const cancelRef = useRef(null);
  const onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;

  useEffect(() => {
    if (!open) return undefined;
    const frameId = requestAnimationFrame(() => cancelRef.current?.focus());
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !submitting) {
        e.preventDefault();
        onCancelRef.current();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      cancelAnimationFrame(frameId);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, submitting]);

  if (!open) return null;

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onCancel();
      }}
      className="modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="room-confirm-modal-title"
        aria-describedby="room-confirm-modal-desc"
        className="w-full max-w-md rounded-2xl border border-cinova-border bg-cinova-card p-6"
      >
        <div className="flex items-start gap-3">
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
              danger
                ? 'border-cinova-danger-border bg-cinova-danger-bg text-cinova-danger'
                : 'border-cinova-border bg-cinova-elevated text-cinova-gold'
            }`}
          >
            {svgName ? (
              <AssetSvgIcon name={svgName} className="h-5 w-5" />
            ) : (
              <Icon className="h-5 w-5" />
            )}
          </div>
          <div>
            <h2
              id="room-confirm-modal-title"
              className="font-display text-lg font-bold text-cinova-text"
            >
              {title}
            </h2>
            <p
              id="room-confirm-modal-desc"
              className="mt-1 text-xs leading-relaxed text-cinova-secondary-text"
            >
              {description}
            </p>
          </div>
        </div>

        <div className="mt-6 flex flex-col-reverse gap-2.5 sm:flex-row sm:items-center sm:justify-end">
          <button
            ref={cancelRef}
            type="button"
            onClick={onCancel}
            disabled={submitting}
            className="min-h-[40px] w-full rounded-xl border border-cinova-border bg-transparent px-4 py-2 text-xs font-semibold text-cinova-text transition-colors hover:bg-cinova-elevated disabled:opacity-50 sm:w-auto"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={submitting}
            className={`min-h-[40px] w-full rounded-xl px-4 py-2 text-xs font-bold transition-colors disabled:opacity-60 sm:w-auto ${
              danger
                ? 'border border-cinova-danger-border bg-cinova-danger text-white hover:opacity-90'
                : 'bg-cinova-gold text-cinova-on-gold hover:bg-cinova-gold-hover'
            }`}
          >
            {submitting ? submittingLabel : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function RoomPage({ getFallbackBackRoute }) {
  const { roomId } = useParams();
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const {
    buddies,
    inviteBuddyToRoom,
    sendBuddyRequest,
    respondBuddyRequest,
    cancelBuddyRequest,
    getRelationshipWith,
  } = useBuddies();
  const navigate = useNavigate();

  const videoRef = useRef(null);
  const playerContainerRef = useRef(null);
  const mediaSectionRef = useRef(null);
  const commsSectionRef = useRef(null);
  const chatScrollContainerRef = useRef(null);
  const chatEndRef = useRef(null);
  const isNearChatBottomRef = useRef(true);
  const prevChatCountRef = useRef(0);
  const chatInputRef = useRef(null);
  const playbackStateRef = useRef(null);
  const lastProgressSaveRef = useRef(0);
  const lastWatchTickRef = useRef(Date.now());
  const hasWatchedCurrentVideoRef = useRef(false);
  const endedEmittedKeyRef = useRef('');
  const isSeekingRef = useRef(false);
  const seekPreviewRef = useRef(null);
  const seekLockUntilRef = useRef(0);
  const lastCommittedSeekAtRef = useRef(0);
  const lastAppliedPlaybackVerRef = useRef(-1);

  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState('');
  const [room, setRoom] = useState(null);
  const [members, setMembers] = useState([]);
  const [videos, setVideos] = useState([]);
  const [externalVideos, setExternalVideos] = useState([]);
  const [playbackState, setPlaybackState] = useState(null);
  const [readiness, setReadiness] = useState([]);
  const [chatMessages, setChatMessages] = useState([]);
  const [chatReadWatermarks, setChatReadWatermarks] = useState({});
  const [chatDeliveryWatermarks, setChatDeliveryWatermarks] = useState({});
  const [rejoinRequests, setRejoinRequests] = useState([]);
  const [isCreator, setIsCreator] = useState(false);
  const [polls, setPolls] = useState([]);
  const [winnerBanner, setWinnerBanner] = useState(null);
  const [playlistCompleted, setPlaylistCompleted] = useState(false);
  const [autoPlayNext, setAutoPlayNext] = useState(true);
  const [myManualPresence, setMyManualPresence] = useState(user?.presence_status === 'busy' ? 'busy' : 'online');

  const [socketConnected, setSocketConnected] = useState(false);
  const initialTabParam = searchParams.get('tab') === 'members' ? 'members' : 'chat';
  const [activeTab, setActiveTab] = useState(initialTabParam);
  const activeTabRef = useRef(initialTabParam);
  const [activeMediaTab, setActiveMediaTab] = useState('queue');
  const [unreadChat, setUnreadChat] = useState(0);
  const [newMessagesBelow, setNewMessagesBelow] = useState(0);
  const [replyingTo, setReplyingTo] = useState(null);
  const [reactionPickerMsgId, setReactionPickerMsgId] = useState(null);
  const [highlightedMsgId, setHighlightedMsgId] = useState(null);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deletingRoom, setDeletingRoom] = useState(false);
  const [failedMessage, setFailedMessage] = useState(null);
  const [fullscreenChatOpen, setFullscreenChatOpen] = useState(false);
  const fullscreenChatOpenRef = useRef(false);
  const isFullscreenRef = useRef(false);
  const [chatInput, setChatInput] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const sendingChatRef = useRef(false);
  const [chatError, setChatError] = useState('');
  const [actionError, setActionError] = useState('');
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false);
  const [leavingRoom, setLeavingRoom] = useState(false);
  const [closeConfirmOpen, setCloseConfirmOpen] = useState(false);
  const [closingRoom, setClosingRoom] = useState(false);
  const [removeMemberTarget, setRemoveMemberTarget] = useState(null);
  const [removingMember, setRemovingMember] = useState(false);

  // Video player UI state
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedPercent, setBufferedPercent] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [videoLoading, setVideoLoading] = useState(false);
  const [videoBuffering, setVideoBuffering] = useState(false);
  const [videoError, setVideoError] = useState('');
  const [playbackDriftHigh, setPlaybackDriftHigh] = useState(false);
  const [syncPending, setSyncPending] = useState(false);
  const [videoReloadKey, setVideoReloadKey] = useState(0);
  const [signedStreamUrl, setSignedStreamUrl] = useState('');
  const [syncNotice, setSyncNotice] = useState('');
  const syncPendingRef = useRef(false);
  const syncPendingTimerRef = useRef(null);

  // Upload state
  const [uploadFile, setUploadFile] = useState(null);
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadError, setUploadError] = useState('');
  const [uploadSuccess, setUploadSuccess] = useState('');

  // Copy feedback
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [copyToast, setCopyToast] = useState('');
  const [copiedExternalUrl, setCopiedExternalUrl] = useState(false);

  // Streaming platform integration state
  const [platformSubmitting, setPlatformSubmitting] = useState(false);
  const [platformError, setPlatformError] = useState('');
  const [platformSuccess, setPlatformSuccess] = useState('');

  // Direct buddy invite modal
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [invitedBuddyIds, setInvitedBuddyIds] = useState(() => new Set());
  const [invitingBuddyId, setInvitingBuddyId] = useState(null);
  const [inviteBuddyFeedback, setInviteBuddyFeedback] = useState({ type: '', text: '' });
  const [buddyActionBusyId, setBuddyActionBusyId] = useState(null);

  // Forced exit modal (removed or closed)
  const [terminationModal, setTerminationModal] = useState(null);

  const {
    isFullscreen,
    controlsVisible,
    skipFeedback,
    toggleFullscreen,
    showControlsTemporarily,
    handleVideoSurfaceTap,
  } = useFullscreenPlayer(playerContainerRef, Boolean(playbackState?.is_playing));

  const {
    callState,
    activeCallRoomId,
    setIsRoomFullscreen,
    setRoomActiveCall,
    getRoomActiveCall,
    startCall,
    joinActiveCall,
    endCall,
  } = useCall();

  const roomActiveCall = getRoomActiveCall(roomId);
  const endCallRef = useRef(endCall);
  endCallRef.current = endCall;
  const activeCallRoomIdRef = useRef(activeCallRoomId);
  activeCallRoomIdRef.current = activeCallRoomId;
  const callStateRef = useRef(callState);
  callStateRef.current = callState;

  useEffect(() => {
    const tab = searchParams.get('tab');
    if (tab === 'members' || tab === 'chat') {
      setActiveTab(tab);
    }
  }, [searchParams]);

  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);

  useEffect(() => {
    fullscreenChatOpenRef.current = fullscreenChatOpen;
  }, [fullscreenChatOpen]);

  useEffect(() => {
    isFullscreenRef.current = isFullscreen;
    setIsRoomFullscreen(isFullscreen);
    if (!isFullscreen) {
      setFullscreenChatOpen(false);
    }
    return () => {
      setIsRoomFullscreen(false);
    };
  }, [isFullscreen, setIsRoomFullscreen]);

  const showNotice = useCallback((msg) => {
    setSyncNotice(msg);
    setTimeout(() => {
      setSyncNotice((prev) => (prev === msg ? '' : prev));
    }, 3000);
  }, []);

  const savePersonalProgress = useCallback(
    async (force = false) => {
      const el = videoRef.current;
      const state = playbackStateRef.current;
      if (!el || !state?.video_id || !hasWatchedCurrentVideoRef.current) return;

      const now = Date.now();
      if (!force && now - lastProgressSaveRef.current < 10000) return;

      const delta = !el.paused
        ? Math.max(0, Math.round((now - lastWatchTickRef.current) / 1000))
        : 0;
      lastProgressSaveRef.current = now;
      lastWatchTickRef.current = now;

      const dur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : null;
      try {
        await api.post('/history/progress', {
          videoId: state.video_id,
          roomId: Number(roomId),
          positionSeconds: el.currentTime || 0,
          durationSeconds: dur,
          watchedDeltaSeconds: delta,
          isCompleted: Boolean(dur && dur > 5 && el.currentTime / dur >= 0.95),
        });
      } catch {
        // Non-blocking
      }
    },
    [roomId]
  );

  const saveYouTubeProgress = useCallback(
    async ({ positionSeconds, durationSeconds, watchedDeltaSeconds, isCompleted, videoTitle }) => {
      const state = playbackStateRef.current;
      if (!state?.external_video_id || state?.platform_id !== 'youtube') return;
      try {
        await api.post('/history/progress', {
          sourceType: 'youtube',
          externalVideoId: state.external_video_id,
          videoTitle: videoTitle || state.external_title || '',
          roomId: Number(roomId),
          positionSeconds,
          durationSeconds,
          watchedDeltaSeconds,
          isCompleted,
        });
      } catch {
        // Non-blocking
      }
    },
    [roomId]
  );

  const applySyncedState = useCallback(
    (incoming) => {
      if (!incoming) return;
      const incomingVer = Number(incoming.version ?? -1);
      const isManualSync = incoming.action === 'sync';
      if (!isManualSync && incomingVer >= 0 && lastAppliedPlaybackVerRef.current > incomingVer) {
        return;
      }
      if (incomingVer >= 0) {
        lastAppliedPlaybackVerRef.current = incomingVer;
      }

      const prevVideoId = playbackStateRef.current?.video_id;
      playbackStateRef.current = incoming;
      setPlaybackState(incoming);

      if (syncPendingRef.current) {
        syncPendingRef.current = false;
        setSyncPending(false);
        if (syncPendingTimerRef.current) clearTimeout(syncPendingTimerRef.current);
        showNotice('Synced with room');
      }

      if (incoming.actorName && incoming.action && incoming.action !== 'sync') {
        const label =
          incoming.action === 'play'
            ? 'started playback'
            : incoming.action === 'pause'
            ? 'paused'
            : incoming.action === 'seek'
            ? `seeked to ${formatDuration(incoming.position_seconds)}`
            : incoming.action === 'select_platform'
            ? `shared ${incoming.platform_name || 'a streaming link'}`
            : incoming.action === 'poll_winner_autoplay'
            ? 'started the winning video'
            : incoming.action === 'poll_tie_autoplay'
            ? 'resolved tie — playing earliest uploaded video first'
            : incoming.action === 'auto_sequence_start'
            ? 'started playing in upload sequence'
            : incoming.action === 'auto_next'
            ? 'advanced to next video'
            : 'changed the video';
        showNotice(`${incoming.actorName} ${label}`);
      }

      const el = videoRef.current;
      if (incoming.source_type === 'external') {
        if (el && !el.paused) {
          el.pause();
          savePersonalProgress(true);
        }
        setAutoplayBlocked(false);
        setVideoLoading(false);
        setVideoBuffering(false);
        setVideoError('');
        setPlaybackDriftHigh(false);
        return;
      }

      if (!el || !incoming.video_id) return;

      if (Number(prevVideoId) !== Number(incoming.video_id)) {
        hasWatchedCurrentVideoRef.current = false;
        endedEmittedKeyRef.current = '';
        setAutoplayBlocked(false);
        setVideoError('');
        setVideoBuffering(false);
        setVideoLoading(true);
        setPlaybackDriftHigh(false);
        return;
      }

      const basePos =
        incoming.computed_position_seconds !== undefined
          ? Number(incoming.computed_position_seconds)
          : Number(incoming.position_seconds || 0);
      const serverTs = Number(incoming.server_timestamp || Date.now());
      const networkLag = incoming.is_playing ? Math.max(0, (Date.now() - serverTs) / 1000) : 0;
      const targetPos = basePos + networkLag;

      // Never yank the timeline while the user is actively dragging or just committed a seek
      const seekLocked = isSeekingRef.current || Date.now() < seekLockUntilRef.current;
      if (!seekLocked && Number.isFinite(targetPos) && Math.abs(el.currentTime - targetPos) > 0.9) {
        el.currentTime = Math.min(targetPos, el.duration || targetPos);
        setCurrentTime(el.currentTime);
      }
      if (!seekLocked) {
        setPlaybackDriftHigh(false);
      }

      if (incoming.is_playing) {
        hasWatchedCurrentVideoRef.current = true;
        lastWatchTickRef.current = Date.now();
        if (el.paused) {
          el.play()
            .then(() => setAutoplayBlocked(false))
            .catch(() => {
              setAutoplayBlocked(true);
            });
        }
      } else if (!el.paused) {
        el.pause();
        savePersonalProgress(true);
      }
    },
    [savePersonalProgress, showNotice]
  );

  // Initial room fetch
  useEffect(() => {
    let active = true;
    const loadRoom = async () => {
      try {
        const { data } = await api.get(`/rooms/${roomId}`);
        if (!active) return;
        setRoom(data.room);
        setPlaylistCompleted(Boolean(data.room?.playlist_completed));
        setAutoPlayNext(data.room?.auto_play_next !== false);
        setMembers(data.members || []);
        setVideos(data.room?.visibility === 'public' ? [] : (data.videos || []));
        setExternalVideos(data.externalVideos || []);
        setReadiness(data.readiness || []);
        setChatMessages(data.chatMessages || []);
        setChatReadWatermarks(data.chatReadWatermarks || {});
        setChatDeliveryWatermarks(data.chatDeliveryWatermarks || {});
        setRejoinRequests(data.rejoinRequests || []);
        setIsCreator(Boolean(data.isCreator));
        playbackStateRef.current = data.playbackState;
        setPlaybackState(data.playbackState);
        if (data.playbackState?.source_type === 'external' || data.room?.visibility === 'public') {
          setActiveMediaTab('platforms');
        }
      } catch (err) {
        if (!active) return;
        setPageError(err.response?.data?.message || 'Unable to load watching room.');
      } finally {
        if (active) setLoading(false);
      }
    };
    loadRoom();
    return () => {
      active = false;
    };
  }, [roomId]);

  // Emit live "Watching" (purple) presence status whenever playback starts or pauses
  useEffect(() => {
    if (!room || !socketConnected) return;
    const activeVideo = videos.find((v) => Number(v.id) === Number(playbackState?.video_id));
    const title =
      playbackState?.source_type === 'external'
        ? playbackState?.external_title || playbackState?.platform_name || 'Stream'
        : activeVideo?.title || 'a video';
    getSocket()?.emit('presence:watching', {
      roomId: Number(roomId),
      isWatching: Boolean(playbackState?.is_playing),
      title,
    });
  }, [playbackState?.is_playing, playbackState?.video_id, playbackState?.source_type, playbackState?.external_title, room?.id, socketConnected, roomId]);

  // Socket.IO connection & real-time events
  useEffect(() => {
    if (!room || pageError) return;
    const socket = getSocket();
    if (!socket) return;

    let cancelled = false;
    let hasJoinedSocket = false;
    let joinTimer = null;
    let retryTimer = null;

    const joinChannel = () => {
      if (cancelled) return;
      socket.emit('room:join', { roomId: Number(roomId) }, (ack) => {
        if (cancelled) {
          if (ack?.success) {
            socket.emit('room:leave', { roomId: Number(roomId) });
          }
          return;
        }
        if (ack?.success) {
          hasJoinedSocket = true;
          setSocketConnected(true);
          if (ack.members) setMembers(ack.members);
          if (ack.readiness) setReadiness(ack.readiness);
          if (ack.polls) setPolls(ack.polls);
          if (ack.externalVideos) setExternalVideos(ack.externalVideos);
          if (ack.playbackState) applySyncedState(ack.playbackState);
          if (ack.chatReadWatermarks) setChatReadWatermarks(ack.chatReadWatermarks);
          if (ack.chatDeliveryWatermarks) setChatDeliveryWatermarks(ack.chatDeliveryWatermarks);
          if (ack.activeCall !== undefined) setRoomActiveCall(roomId, ack.activeCall);
        } else {
          setSocketConnected(false);
          retryTimer = setTimeout(() => {
            if (!cancelled && socket.connected) joinChannel();
          }, 2000);
        }
      });
    };

    const handleDisconnect = () => {
      setSocketConnected(false);
    };

    const handleMembersUpdated = (payload) => {
      if (Number(payload.roomId) === Number(roomId)) {
        setMembers(payload.members || []);
      }
    };

    const handleVideosUpdated = (payload) => {
      if (Number(payload.roomId) === Number(roomId)) {
        setVideos(room?.visibility === 'public' ? [] : (payload.videos || []));
      }
    };

    const handleExternalVideosUpdated = (payload) => {
      if (Number(payload.roomId) === Number(roomId) && Array.isArray(payload.externalVideos)) {
        setExternalVideos(payload.externalVideos);
      }
    };

    const handlePlaybackSync = (payload) => {
      if (Number(payload?.room_id) === Number(roomId)) {
        applySyncedState(payload);
      }
    };

    const handleReadinessUpdated = (payload) => {
      if (Number(payload.roomId) === Number(roomId)) {
        setReadiness(payload.readiness || []);
      }
    };

    const handleChatMessage = (msg) => {
      if (Number(msg.room_id) === Number(roomId)) {
        setChatMessages((prev) =>
          prev.some((item) => Number(item.id) === Number(msg.id)) ? prev : [...prev, msg]
        );
        const isFromOther = Number(msg.sender_id) !== Number(user?.id);
        const isViewingChat =
          activeTabRef.current === 'chat' ||
          (isFullscreenRef.current && fullscreenChatOpenRef.current);
        const isPageVisible =
          typeof document === 'undefined' || document.visibilityState === 'visible';

        if (isFromOther && msg.id && msg.message_type !== 'system') {
          // Always acknowledge delivery when socket receives the message
          socket.emit('chat:mark_delivered', {
            roomId: Number(roomId),
            lastDeliveredMessageId: Number(msg.id),
          });
        }

        if (!isViewingChat) {
          setUnreadChat((c) => c + 1);
        } else if (isFromOther && msg.id && isPageVisible) {
          // Mark latest message read ONLY when actively viewing chat on a visible tab
          socket.emit('chat:mark_read', {
            roomId: Number(roomId),
            lastReadMessageId: Number(msg.id),
          });
        }
      }
    };

    const handleReactionUpdated = ({ roomId: rId, messageId, reactions }) => {
      if (Number(rId) !== Number(roomId)) return;
      setChatMessages((prev) =>
        prev.map((m) =>
          Number(m.id) === Number(messageId) ? { ...m, reactions: reactions || [] } : m
        )
      );
    };

    const handleDeliveryReceipt = ({ roomId: rId, userId: peerId, lastDeliveredMessageId }) => {
      if (Number(rId) !== Number(roomId)) return;
      setChatDeliveryWatermarks((prev) => ({
        ...prev,
        [Number(peerId)]: Math.max(
          Number(prev[Number(peerId)] || 0),
          Number(lastDeliveredMessageId || 0)
        ),
      }));
    };

    const handleDeliveryWatermarks = ({ roomId: rId, watermarks }) => {
      if (Number(rId) !== Number(roomId) || !watermarks) return;
      setChatDeliveryWatermarks((prev) => {
        const next = { ...prev };
        for (const [uid, msgId] of Object.entries(watermarks)) {
          next[Number(uid)] = Math.max(Number(next[Number(uid)] || 0), Number(msgId || 0));
        }
        return next;
      });
    };

    const handleReadReceipt = ({ roomId: rId, userId: readerId, lastReadMessageId }) => {
      if (Number(rId) !== Number(roomId)) return;
      const numericMsgId = Number(lastReadMessageId || 0);
      setChatReadWatermarks((prev) => ({
        ...prev,
        [Number(readerId)]: Math.max(Number(prev[Number(readerId)] || 0), numericMsgId),
      }));
      setChatDeliveryWatermarks((prev) => ({
        ...prev,
        [Number(readerId)]: Math.max(Number(prev[Number(readerId)] || 0), numericMsgId),
      }));
    };

    const handleReadWatermarks = ({ roomId: rId, watermarks }) => {
      if (Number(rId) !== Number(roomId) || !watermarks) return;
      setChatReadWatermarks(watermarks);
    };

    const handleRoomDeleted = (payload) => {
      if (Number(payload.roomId) === Number(roomId)) {
        savePersonalProgress(true);
        if (
          Number(activeCallRoomIdRef.current) === Number(roomId) &&
          ACTIVE_CALL_STATES.includes(callStateRef.current)
        ) {
          endCallRef.current();
        }
        setTerminationModal({
          title: 'Room Deleted',
          message:
            payload.message || 'This room has been permanently deleted by the host.',
          actionLabel: 'Back to Dashboard',
          actionTo: '/dashboard',
        });
      }
    };

    const handleMemberRemoved = (payload) => {
      if (Number(payload.roomId) === Number(roomId)) {
        savePersonalProgress(true);
        if (
          Number(activeCallRoomIdRef.current) === Number(roomId) &&
          ACTIVE_CALL_STATES.includes(callStateRef.current)
        ) {
          endCallRef.current();
        }
        setTerminationModal({
          title: 'Removed From Room',
          message: payload.message || 'You have been removed from this room by the host.',
          actionLabel: 'Back to Dashboard',
          actionTo: '/dashboard',
        });
      }
    };

    const handleRoomClosed = (payload) => {
      if (Number(payload.roomId) === Number(roomId)) {
        savePersonalProgress(true);
        if (
          Number(activeCallRoomIdRef.current) === Number(roomId) &&
          ACTIVE_CALL_STATES.includes(callStateRef.current)
        ) {
          endCallRef.current();
        }
        setTerminationModal({
          title: 'Room Closed',
          message:
            payload.message ||
            'The host closed this room. Uploaded videos remain available in Watch History for 7 days.',
          actionLabel: 'Go to Replay Vault',
          actionTo: '/history',
        });
      }
    };

    const handleRejoinRequestsUpdated = (payload) => {
      if (Number(payload.roomId) === Number(roomId)) {
        setRejoinRequests(payload.rejoinRequests || []);
      }
    };

    const handlePollList = ({ roomId: pRid, polls: list }) => {
      if (Number(pRid) === Number(roomId)) setPolls(list || []);
    };
    const handlePollCreated = ({ roomId: pRid, poll }) => {
      if (Number(pRid) === Number(roomId) && poll) {
        setPolls((prev) => [poll, ...prev.filter((p) => p.id !== poll.id)]);
      }
    };
    const handlePollUpdated = ({ roomId: pRid, poll }) => {
      if (Number(pRid) === Number(roomId) && poll) {
        setPolls((prev) => prev.map((p) => (p.id === poll.id ? { ...poll, my_vote_option_id: p.my_vote_option_id } : p)));
      }
    };
    const handlePollClosed = ({ roomId: pRid, poll }) => {
      if (Number(pRid) === Number(roomId) && poll) {
        setPolls((prev) => prev.map((p) => (p.id === poll.id ? { ...poll, my_vote_option_id: p.my_vote_option_id } : p)));
      }
    };
    const handleMyVoteUpdated = ({ roomId: pRid, pollId, myVoteOptionId }) => {
      if (Number(pRid) === Number(roomId) && pollId) {
        setPolls((prev) =>
          prev.map((p) => (Number(p.id) === Number(pollId) ? { ...p, my_vote_option_id: Number(myVoteOptionId) } : p))
        );
      }
    };
    const handleWinnerAnnouncement = (payload) => {
      if (Number(payload?.roomId) === Number(roomId)) {
        setWinnerBanner(payload);
        setPlaylistCompleted(false);
        if (payload.autoStartedVideo) {
          setActiveTab('polls');
        }
      }
    };
    const handlePlaylistState = (payload) => {
      if (Number(payload?.roomId) === Number(roomId)) {
        if (payload.playlistCompleted !== undefined) setPlaylistCompleted(Boolean(payload.playlistCompleted));
        if (payload.autoPlayNext !== undefined) setAutoPlayNext(Boolean(payload.autoPlayNext));
      }
    };
    const handlePresenceChanged = (payload) => {
      if (!payload?.userId) return;
      setMembers((prev) =>
        prev.map((m) =>
          Number(m.user_id) === Number(payload.userId)
            ? {
                ...m,
                is_connected: Boolean(payload.isOnline),
                presence_status: payload.presenceStatus || m.presence_status,
                activity: payload.activity || m.activity,
              }
            : m
        )
      );
    };

    socket.on('connect', joinChannel);
    socket.on('disconnect', handleDisconnect);
    socket.on('room:members_updated', handleMembersUpdated);
    socket.on('room:videos_updated', handleVideosUpdated);
    socket.on('room:external_videos_updated', handleExternalVideosUpdated);
    socket.on('playback:sync', handlePlaybackSync);
    socket.on('readiness:updated', handleReadinessUpdated);
    socket.on('chat:message', handleChatMessage);
    socket.on('chat:reaction_updated', handleReactionUpdated);
    socket.on('chat:delivery_receipt', handleDeliveryReceipt);
    socket.on('chat:delivery_watermarks', handleDeliveryWatermarks);
    socket.on('chat:read_receipt', handleReadReceipt);
    socket.on('chat:read_watermarks', handleReadWatermarks);
    socket.on('room:member_removed', handleMemberRemoved);
    socket.on('room:closed', handleRoomClosed);
    socket.on('room:deleted', handleRoomDeleted);
    socket.on('room:rejoin_requests_updated', handleRejoinRequestsUpdated);
    socket.on('poll:list', handlePollList);
    socket.on('poll:created', handlePollCreated);
    socket.on('poll:updated', handlePollUpdated);
    socket.on('poll:closed', handlePollClosed);
    socket.on('poll:my_vote_updated', handleMyVoteUpdated);
    socket.on('poll:winner_announcement', handleWinnerAnnouncement);
    socket.on('room:playlist_state', handlePlaylistState);
    socket.on('room:presence_changed', handlePresenceChanged);

    if (socket.connected) {
      joinTimer = setTimeout(joinChannel, 0);
    }

    return () => {
      cancelled = true;
      if (joinTimer) clearTimeout(joinTimer);
      if (retryTimer) clearTimeout(retryTimer);
      savePersonalProgress(true);
      if (hasJoinedSocket) {
        socket.emit('room:leave', { roomId: Number(roomId) });
      }
      socket.off('connect', joinChannel);
      socket.off('disconnect', handleDisconnect);
      socket.off('room:members_updated', handleMembersUpdated);
      socket.off('room:videos_updated', handleVideosUpdated);
      socket.off('room:external_videos_updated', handleExternalVideosUpdated);
      socket.off('playback:sync', handlePlaybackSync);
      socket.off('readiness:updated', handleReadinessUpdated);
      socket.off('chat:message', handleChatMessage);
      socket.off('chat:reaction_updated', handleReactionUpdated);
      socket.off('chat:delivery_receipt', handleDeliveryReceipt);
      socket.off('chat:delivery_watermarks', handleDeliveryWatermarks);
      socket.off('chat:read_receipt', handleReadReceipt);
      socket.off('chat:read_watermarks', handleReadWatermarks);
      socket.off('room:member_removed', handleMemberRemoved);
      socket.off('room:closed', handleRoomClosed);
      socket.off('room:deleted', handleRoomDeleted);
      socket.off('room:rejoin_requests_updated', handleRejoinRequestsUpdated);
      socket.off('poll:list', handlePollList);
      socket.off('poll:created', handlePollCreated);
      socket.off('poll:updated', handlePollUpdated);
      socket.off('poll:closed', handlePollClosed);
      socket.off('poll:my_vote_updated', handleMyVoteUpdated);
      socket.off('poll:winner_announcement', handleWinnerAnnouncement);
      socket.off('room:playlist_state', handlePlaylistState);
      socket.off('room:presence_changed', handlePresenceChanged);
    };
  }, [room?.id, pageError, roomId, user?.id, applySyncedState, savePersonalProgress, setRoomActiveCall]);

  const handleChatScroll = useCallback(() => {
    const el = chatScrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distanceFromBottom < 85;
    isNearChatBottomRef.current = nearBottom;
    if (nearBottom) {
      setNewMessagesBelow(0);
    }
  }, []);

  const scrollChatToBottom = useCallback((smooth = true) => {
    const el = chatScrollContainerRef.current;
    if (!el) return;
    if (smooth && typeof el.scrollTo === 'function') {
      el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    } else {
      el.scrollTop = el.scrollHeight;
    }
    isNearChatBottomRef.current = true;
    setNewMessagesBelow(0);
  }, []);

  const jumpToMessage = useCallback((messageId) => {
    const container = chatScrollContainerRef.current;
    const target = document.getElementById(`chat-msg-${messageId}`);
    if (!container || !target) return;
    // Scroll ONLY inside chat container so the video player NEVER shifts!
    const offsetTop = target.offsetTop - container.clientHeight / 2 + target.clientHeight / 2;
    container.scrollTo({ top: Math.max(0, offsetTop), behavior: 'smooth' });
    setHighlightedMsgId(Number(messageId));
    setTimeout(() => {
      setHighlightedMsgId((prev) => (prev === Number(messageId) ? null : prev));
    }, 2000);
  }, []);

  // Mark latest message read when viewing chat tab (or fullscreen chat) while tab is visible
  useEffect(() => {
    if (!socketConnected || chatMessages.length === 0) return undefined;
    const isViewingChat = activeTab === 'chat' || (isFullscreen && fullscreenChatOpen);
    if (!isViewingChat) return undefined;

    const markLatestRead = () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      const lastMsg = chatMessages[chatMessages.length - 1];
      if (lastMsg?.id) {
        getSocket()?.emit('chat:mark_read', {
          roomId: Number(roomId),
          lastReadMessageId: Number(lastMsg.id),
        });
      }
    };

    markLatestRead();
    document.addEventListener('visibilitychange', markLatestRead);
    window.addEventListener('focus', markLatestRead);
    return () => {
      document.removeEventListener('visibilitychange', markLatestRead);
      window.removeEventListener('focus', markLatestRead);
    };
  }, [activeTab, isFullscreen, fullscreenChatOpen, chatMessages.length, roomId, socketConnected, chatMessages]);

  // Smart independent chat auto-scroll:
  // ONLY scrolls the chat container (NEVER the window/video player),
  // and ONLY when user is near the bottom (or sent the message themselves).
  useEffect(() => {
    const el = chatScrollContainerRef.current;
    if (!el) {
      prevChatCountRef.current = chatMessages.length;
      return;
    }

    const added = chatMessages.length - prevChatCountRef.current;
    const isInitialLoad = prevChatCountRef.current === 0 && chatMessages.length > 0;
    prevChatCountRef.current = chatMessages.length;

    if (isInitialLoad) {
      // Jump chat container directly to latest on initial load without scrolling the page
      el.scrollTop = el.scrollHeight;
      isNearChatBottomRef.current = true;
      setNewMessagesBelow(0);
      return;
    }

    if (added <= 0) return;

    const latestMsg = chatMessages[chatMessages.length - 1];
    const sentByMe = Number(latestMsg?.sender_id) === Number(user?.id);

    if (isNearChatBottomRef.current || sentByMe) {
      scrollChatToBottom(true);
    } else if (activeTab === 'chat') {
      setNewMessagesBelow((count) => count + added);
    }
  }, [chatMessages, activeTab, user?.id, scrollChatToBottom]);

  // Periodic drift correction heartbeat every 4s while playing
  useEffect(() => {
    const timer = setInterval(() => {
      const el = videoRef.current;
      const st = playbackStateRef.current;
      if (!el || !st || !st.is_playing || !st.video_id) {
        setPlaybackDriftHigh(false);
        return;
      }
      // Never fight the user while dragging or right after seeking
      if (isSeekingRef.current || Date.now() < seekLockUntilRef.current) {
        setPlaybackDriftHigh(false);
        return;
      }

      const basePos =
        st.computed_position_seconds !== undefined
          ? Number(st.computed_position_seconds)
          : Number(st.position_seconds || 0);
      const elapsed = Math.max(0, (Date.now() - Number(st.server_timestamp || Date.now())) / 1000);
      const expected = basePos + elapsed;
      const drift = Math.abs(el.currentTime - expected);
      setPlaybackDriftHigh(drift > 1.8);
      if (drift > 1.8 && Number.isFinite(el.duration)) {
        el.currentTime = Math.min(expected, el.duration);
        setPlaybackDriftHigh(false);
      }
    }, 4000);
    return () => clearInterval(timer);
  }, []);

  const currentVideo = videos.find((v) => Number(v.id) === Number(playbackState?.video_id)) || null;
  const myReadiness = readiness.find((r) => Number(r.user_id) === Number(user?.id));
  const readyCount = readiness.filter((r) => r.is_ready).length;

  useEffect(() => {
    setCurrentTime(0);
    setDuration(0);
    setBufferedPercent(0);
    setVideoError('');
    setVideoBuffering(false);
    setPlaybackDriftHigh(false);
    setVideoLoading(Boolean(currentVideo?.id));
    setSignedStreamUrl('');
  }, [currentVideo?.id]);

  // Fetch short-lived, single-video signed stream URL (avoids putting long-lived JWT in query string)
  useEffect(() => {
    if (!currentVideo?.id) {
      setSignedStreamUrl('');
      return undefined;
    }
    let active = true;
    fetchSignedVideoStreamUrl(currentVideo.id)
      .then((url) => {
        if (active) setSignedStreamUrl(url);
      })
      .catch(() => {
        if (active) {
          setVideoLoading(false);
          setVideoError('Unable to load this video stream. Please retry.');
        }
      });
    return () => {
      active = false;
    };
  }, [currentVideo?.id, videoReloadKey]);

  useEffect(() => {
    return () => {
      if (syncPendingTimerRef.current) clearTimeout(syncPendingTimerRef.current);
    };
  }, []);

  const handleManualSyncRequest = useCallback(() => {
    const socket = getSocket();
    if (!socket || !socket.connected) {
      showNotice('Waiting for room connection...');
      return;
    }
    syncPendingRef.current = true;
    setSyncPending(true);
    if (syncPendingTimerRef.current) clearTimeout(syncPendingTimerRef.current);
    syncPendingTimerRef.current = setTimeout(() => {
      syncPendingRef.current = false;
      setSyncPending(false);
    }, 4000);
    socket.emit('playback:sync_request', { roomId: Number(roomId) });
  }, [roomId, showNotice]);

  const handleRetryVideoStream = () => {
    setVideoError('');
    setVideoBuffering(false);
    setVideoLoading(true);
    setVideoReloadKey((k) => k + 1);
    const socket = getSocket();
    if (socket?.connected) {
      socket.emit('playback:sync_request', { roomId: Number(roomId) });
    }
  };

  const videoSyncStatus = resolvePlaybackSyncStatus({
    hasMedia: Boolean(currentVideo),
    socketConnected,
    hasError: Boolean(videoError),
    isLoading: videoLoading,
    autoplayBlocked,
    isBuffering: videoBuffering,
    isSyncing: syncPending || playbackDriftHigh,
    isPlaying: Boolean(playbackState?.is_playing),
  });

  const videoSyncBadgeOverride =
    videoSyncStatus === 'error'
      ? 'Stream Error'
      : videoSyncStatus === 'syncing' && playbackDriftHigh
      ? 'Catching Up'
      : '';

  const handleToggleReady = () => {
    if (!playbackState?.video_id) return;
    const socket = getSocket();
    socket?.emit('playback:ready', {
      roomId: Number(roomId),
      videoId: playbackState.video_id,
      isReady: !myReadiness?.is_ready,
    });
  };

  const handlePlaybackAction = (action, customPosition) => {
    const socket = getSocket();
    const el = videoRef.current;
    if (!socket || !playbackState?.video_id) return;

    hasWatchedCurrentVideoRef.current = true;
    const rawPos = customPosition !== undefined ? Number(customPosition) : el?.currentTime || 0;
    const maxDur =
      el && Number.isFinite(el.duration) && el.duration > 0 ? el.duration : duration || 0;
    const pos = maxDur > 0 ? Math.min(maxDur, Math.max(0, rawPos)) : Math.max(0, rawPos);

    if (action === 'seek') {
      const now = Date.now();
      isSeekingRef.current = false;
      seekPreviewRef.current = null;
      seekLockUntilRef.current = now + 2200;
      if (el && Number.isFinite(pos)) {
        el.currentTime = pos;
      }
      setCurrentTime(pos);
      setPlaybackDriftHigh(false);
      if (maxDur > 0 && pos < maxDur - 2) {
        endedEmittedKeyRef.current = '';
      }
      if (playbackStateRef.current) {
        playbackStateRef.current = {
          ...playbackStateRef.current,
          position_seconds: pos,
          computed_position_seconds: pos,
          server_timestamp: now,
        };
      }
    }

    if (action === 'play' && el && el.paused) {
      el.play()
        .then(() => setAutoplayBlocked(false))
        .catch(() => {});
    }

    socket.emit('playback:action', {
      roomId: Number(roomId),
      action,
      positionSeconds: pos,
    });
  };

  const commitUploadedSeek = (targetSec) => {
    const now = Date.now();
    if (now - lastCommittedSeekAtRef.current < 120) return;
    lastCommittedSeekAtRef.current = now;
    handlePlaybackAction('seek', targetSec);
  };

  const handleExternalPlaybackAction = useCallback(
    (action, positionSeconds = 0) => {
      const socket = getSocket();
      if (!socket) return;
      socket.emit('playback:action', {
        roomId: Number(roomId),
        action,
        positionSeconds,
      });
    },
    [roomId]
  );

  const handleSharePlatformLink = async ({ platformId, url, title }) => {
    setPlatformError('');
    setPlatformSuccess('');
    setPlatformSubmitting(true);

    const socket = getSocket();
    if (socket && socket.connected) {
      return new Promise((resolve) => {
        socket.emit(
          'room:set_platform_link',
          { roomId: Number(roomId), platformId, url, title },
          (ack) => {
            setPlatformSubmitting(false);
            if (ack?.success) {
              if (ack.playbackState) applySyncedState(ack.playbackState);
              if (Array.isArray(ack.externalVideos)) setExternalVideos(ack.externalVideos);
              setPlatformSuccess(
                `${ack.platform?.name || 'Platform'} link shared with everyone in the room.`
              );
              setTimeout(() => setPlatformSuccess(''), 3500);
              resolve(true);
            } else {
              setPlatformError(ack?.message || 'Failed to share streaming link.');
              resolve(false);
            }
          }
        );
      });
    }

    try {
      const { data } = await api.post(`/rooms/${roomId}/platform-link`, {
        platformId,
        url,
        title,
      });
      if (data.playbackState) applySyncedState(data.playbackState);
      if (Array.isArray(data.externalVideos)) setExternalVideos(data.externalVideos);
      setPlatformSuccess(
        `${data.platform?.name || 'Platform'} link shared with everyone in the room.`
      );
      setTimeout(() => setPlatformSuccess(''), 3500);
      return true;
    } catch (err) {
      setPlatformError(err.response?.data?.message || 'Failed to share streaming link.');
      return false;
    } finally {
      setPlatformSubmitting(false);
    }
  };

  const handleCopyExternalUrl = async (url) => {
    if (!url) return;
    const ok = await copyToClipboard(url);
    if (ok) {
      setCopiedExternalUrl(true);
      showCopySuccessToast('Copied Successfully!');
      setTimeout(() => setCopiedExternalUrl(false), 2200);
    }
  };

  const handleRelativeSeek = (deltaSeconds) => {
    const el = videoRef.current;
    if (!el || !playbackState?.video_id) return;
    const maxDur =
      Number.isFinite(el.duration) && el.duration > 0 ? el.duration : duration || 0;
    const rawTarget = (el.currentTime || 0) + deltaSeconds;
    const clampedTarget =
      maxDur > 0 ? Math.min(maxDur, Math.max(0, rawTarget)) : Math.max(0, rawTarget);
    el.currentTime = clampedTarget;
    setCurrentTime(clampedTarget);
    handlePlaybackAction('seek', clampedTarget);
  };

  const handleManualPlay = () => {
    const el = videoRef.current;
    if (!el) return;
    hasWatchedCurrentVideoRef.current = true;
    el.play()
      .then(() => {
        setAutoplayBlocked(false);
        const socket = getSocket();
        socket?.emit('playback:sync_request', { roomId: Number(roomId) });
      })
      .catch(() => {});
  };

  const handleSelectVideo = (videoId) => {
    savePersonalProgress(true);
    const socket = getSocket();
    socket?.emit('room:select_video', { roomId: Number(roomId), videoId });
  };

  const handleUploadVideo = async (e) => {
    e.preventDefault();
    if (room?.visibility === 'public') {
      setUploadError('Personal video uploads are disabled in Public Rooms. Use YouTube links instead.');
      return;
    }
    if (videos.length >= (room?.max_videos_per_group || 5)) {
      setUploadError(
        `Maximum group limit of ${room?.max_videos_per_group || 5} uploaded videos reached. Please remove an existing video before uploading a replacement.`
      );
      return;
    }
    if (!uploadFile) {
      setUploadError('Please choose a video file first.');
      return;
    }

    setUploadError('');
    setUploadSuccess('');
    setUploading(true);
    setUploadProgress(0);

    const { durationSeconds, thumbnailDataUrl } = await extractVideoMetadataAndThumbnail(uploadFile);

    const formData = new FormData();
    formData.append('video', uploadFile);
    if (uploadTitle.trim()) {
      formData.append('title', uploadTitle.trim());
    }
    if (durationSeconds) {
      formData.append('durationSeconds', String(durationSeconds));
    }
    if (thumbnailDataUrl) {
      formData.append('thumbnailDataUrl', thumbnailDataUrl);
    }

    try {
      const { data } = await api.post(`/rooms/${roomId}/videos`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        onUploadProgress: (evt) => {
          if (evt.total) {
            setUploadProgress(Math.round((evt.loaded / evt.total) * 100));
          }
        },
      });
      setUploadFile(null);
      setUploadTitle('');
      setUploadProgress(0);
      setPlaylistCompleted(false);
      setUploadSuccess(
        `"${data.video?.title || uploadFile.name}" uploaded to the shared playlist (${videos.length + 1}/${room?.max_videos_per_group || 5}).`
      );
      if (data.video) {
        setVideos((prev) =>
          prev.some((v) => v.id === data.video.id) ? prev : [...prev, data.video]
        );
      }
      if (data.playbackState) {
        applySyncedState(data.playbackState);
      }
    } catch (err) {
      setUploadError(err.response?.data?.message || 'Video upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteRoomVideo = async (video) => {
    if (!video?.id) return;
    try {
      const { data } = await api.delete(`/rooms/${roomId}/videos/${video.id}`);
      if (data?.videos) setVideos(data.videos);
      if (data?.playbackState) applySyncedState(data.playbackState);
    } catch (err) {
      setUploadError(err.response?.data?.message || 'Failed to remove video.');
    }
  };

  const handleReorderVideos = async (orderedVideoIds) => {
    try {
      const { data } = await api.put(`/rooms/${roomId}/videos/reorder`, { orderedVideoIds });
      if (data?.videos) setVideos(data.videos);
      setPlaylistCompleted(false);
    } catch (err) {
      setUploadError(err.response?.data?.message || 'Failed to reorder playlist.');
    }
  };

  const handleToggleAutoPlayNext = (nextVal) => {
    setAutoPlayNext(Boolean(nextVal));
    getSocket()?.emit('room:set_autoplay', { roomId: Number(roomId), autoPlayNext: Boolean(nextVal) });
  };

  const sendChatText = (rawText, { clearInput = false, replyToId = null } = {}) => {
    if (sendingChatRef.current) return;
    const trimmed = String(rawText || '').trim();
    if (!trimmed) return;

    const socket = getSocket();
    if (!socket || !socket.connected) {
      setChatError('Connection lost. Please wait to reconnect and try again.');
      setFailedMessage({ text: trimmed, replyToId });
      return;
    }

    const activeReplyId = replyToId !== null ? replyToId : replyingTo?.id || null;

    sendingChatRef.current = true;
    setSendingChat(true);
    setChatError('');
    setFailedMessage(null);
    if (clearInput) {
      setChatInput('');
      setReplyingTo(null);
    }

    const clientMessageId = `${user?.id || 'u'}-${Date.now()}-${Math.random()
      .toString(36)
      .slice(2, 8)}`;

    const safetyTimer = setTimeout(() => {
      sendingChatRef.current = false;
      setSendingChat(false);
    }, 5000);

    socket.emit(
      'chat:send',
      {
        roomId: Number(roomId),
        message: trimmed,
        clientMessageId,
        replyToMessageId: activeReplyId,
      },
      (ack) => {
        clearTimeout(safetyTimer);
        sendingChatRef.current = false;
        setSendingChat(false);

        if (!ack?.success) {
          setChatError(ack?.message || 'Unable to send message. Please try again.');
          setFailedMessage({ text: trimmed, replyToId: activeReplyId });
          if (clearInput) {
            setChatInput((prev) => (prev ? prev : trimmed));
          }
          return;
        }

        if (ack.chatMessage) {
          setChatMessages((prev) =>
            prev.some((item) => Number(item.id) === Number(ack.chatMessage.id))
              ? prev
              : [...prev, ack.chatMessage]
          );
        }
      }
    );
  };

  const handleToggleReaction = (messageId, emoji) => {
    const socket = getSocket();
    if (!socket || !socket.connected) {
      setChatError('Reconnect to react to messages.');
      return;
    }
    setReactionPickerMsgId(null);
    socket.emit('chat:react', {
      roomId: Number(roomId),
      messageId: Number(messageId),
      emoji,
    });
  };

  const handleSendChat = (e) => {
    e.preventDefault();
    if (e.nativeEvent?.isComposing) return;
    sendChatText(chatInput, { clearInput: true, replyToId: replyingTo?.id || null });
  };

  useEffect(() => {
    if (!inviteModalOpen) return undefined;
    const handleEsc = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setInviteModalOpen(false);
        setInviteBuddyFeedback({ type: '', text: '' });
      }
    };
    document.addEventListener('keydown', handleEsc);
    return () => document.removeEventListener('keydown', handleEsc);
  }, [inviteModalOpen]);

  const handleRemoveMember = (targetUserId, targetName) => {
    setRemoveMemberTarget({ userId: targetUserId, name: targetName });
  };

  const handleConfirmRemoveMember = async () => {
    if (!removeMemberTarget || removingMember) return;
    setRemovingMember(true);
    setActionError('');
    try {
      await api.delete(`/rooms/${roomId}/members/${removeMemberTarget.userId}`);
      setRemoveMemberTarget(null);
    } catch (err) {
      setActionError(err.response?.data?.message || 'Failed to remove member.');
      setRemoveMemberTarget(null);
    } finally {
      setRemovingMember(false);
    }
  };

  const handleReviewRejoin = async (requestId, decision) => {
    setActionError('');
    try {
      const { data } = await api.post(`/rooms/${roomId}/rejoin-requests/${requestId}/review`, {
        decision,
      });
      setRejoinRequests(data.rejoinRequests || []);
    } catch (err) {
      setActionError(err.response?.data?.message || 'Failed to review request.');
    }
  };

  const handleBackNavigation = () => {
    const prevRoute =
      typeof getFallbackBackRoute === 'function' ? getFallbackBackRoute() : null;
    const hasHistory =
      typeof window !== 'undefined' && (window.history.state?.idx ?? 0) > 0;
    if (hasHistory && prevRoute) {
      navigate(-1);
    } else {
      navigate(prevRoute || '/dashboard');
    }
  };

  const handleLeaveRoom = async () => {
    if (leavingRoom) return;
    setLeavingRoom(true);
    await savePersonalProgress(true);
    if (
      Number(activeCallRoomId) === Number(roomId) &&
      ACTIVE_CALL_STATES.includes(callState)
    ) {
      endCall();
    }
    try {
      await api.post(`/rooms/${roomId}/leave`);
      navigate('/dashboard');
    } catch {
      navigate('/dashboard');
    } finally {
      setLeavingRoom(false);
    }
  };

  const handleConfirmCloseRoom = async () => {
    setClosingRoom(true);
    setActionError('');
    await savePersonalProgress(true);
    if (
      Number(activeCallRoomId) === Number(roomId) &&
      ACTIVE_CALL_STATES.includes(callState)
    ) {
      endCall();
    }
    try {
      await api.post(`/rooms/${roomId}/close`);
      navigate('/history');
    } catch (err) {
      setActionError(err.response?.data?.message || 'Failed to close room.');
      setCloseConfirmOpen(false);
    } finally {
      setClosingRoom(false);
    }
  };

  const handleConfirmDeleteRoom = async () => {
    if (deletingRoom) return;
    setDeletingRoom(true);
    setActionError('');
    if (
      Number(activeCallRoomId) === Number(roomId) &&
      ACTIVE_CALL_STATES.includes(callState)
    ) {
      endCall();
    }
    try {
      await api.delete(`/rooms/${roomId}`);
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setActionError(err.response?.data?.message || 'Failed to delete room.');
      setDeleteConfirmOpen(false);
    } finally {
      setDeletingRoom(false);
    }
  };

  const jumpToMediaTab = (tab) => {
    setActiveMediaTab(tab);
    mediaSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const showCopySuccessToast = (msg) => {
    setCopyToast(msg);
    setTimeout(() => {
      setCopyToast((prev) => (prev === msg ? '' : prev));
    }, 2500);
  };

  const handleCopyCode = async () => {
    if (!room?.room_code) return;
    const ok = await copyToClipboard(room.room_code);
    if (ok) {
      setCopiedCode(true);
      showCopySuccessToast('Copied Successfully!');
      setTimeout(() => setCopiedCode(false), 2200);
    }
  };

  const handleCopyInvite = async () => {
    if (!room?.invite_token) return;
    const inviteUrl = `${window.location.origin}/join/${room.invite_token}`;
    const ok = await copyToClipboard(inviteUrl);
    if (ok) {
      setCopiedInvite(true);
      showCopySuccessToast('Copied Successfully!');
      setTimeout(() => setCopiedInvite(false), 2200);
    }
  };

  const handleInviteBuddy = async (buddy) => {
    setInviteBuddyFeedback({ type: '', text: '' });
    setInvitingBuddyId(buddy.user_id);
    try {
      const res = await inviteBuddyToRoom(room.id, buddy.user_id);
      setInvitedBuddyIds((prev) => {
        const next = new Set(prev);
        next.add(Number(buddy.user_id));
        return next;
      });
      setInviteBuddyFeedback({
        type: 'success',
        text: res.message || `Direct invite sent to ${buddy.name}!`,
      });
    } catch (err) {
      setInviteBuddyFeedback({
        type: 'error',
        text: err.response?.data?.message || 'Failed to invite buddy.',
      });
    } finally {
      setInvitingBuddyId(null);
    }
  };

  const handleMemberBuddyAction = async (memberUserId, rel) => {
    setBuddyActionBusyId(memberUserId);
    setActionError('');
    try {
      if (rel.status === 'none') {
        await sendBuddyRequest(memberUserId);
      } else if (rel.status === 'pending_incoming' && rel.friendshipId) {
        await respondBuddyRequest(rel.friendshipId, 'accept');
      } else if (rel.status === 'pending_outgoing' && rel.friendshipId) {
        await cancelBuddyRequest(rel.friendshipId);
      }
    } catch (err) {
      setActionError(err.response?.data?.message || 'Buddy action failed.');
    } finally {
      setBuddyActionBusyId(null);
    }
  };

  const handleLoadedMetadata = () => {
    const el = videoRef.current;
    if (!el) return;
    setVideoError('');
    setDuration(el.duration || 0);
    if (el.readyState >= 2) {
      setVideoLoading(false);
    }

    const st = playbackStateRef.current;
    if (st && st.video_id) {
      if (!currentVideo?.duration_seconds && Number.isFinite(el.duration) && el.duration > 0) {
        api.patch(`/videos/${st.video_id}/duration`, { durationSeconds: el.duration }).catch(() => {});
      }

      const basePos =
        st.computed_position_seconds !== undefined
          ? Number(st.computed_position_seconds)
          : Number(st.position_seconds || 0);
      const lag = st.is_playing
        ? Math.max(0, (Date.now() - Number(st.server_timestamp || Date.now())) / 1000)
        : 0;
      const targetPos = basePos + lag;
      if (targetPos > 0 && Number.isFinite(el.duration)) {
        el.currentTime = Math.min(targetPos, el.duration);
        setCurrentTime(el.currentTime);
      }

      if (st.is_playing) {
        hasWatchedCurrentVideoRef.current = true;
        el.play()
          .then(() => setAutoplayBlocked(false))
          .catch(() => setAutoplayBlocked(true));
      }
    }
  };

  if (loading) {
    return <CinemaLoader label="Powering up your sync room..." minHeight="min-h-[75vh]" />;
  }

  if (pageError || !room) {
    return (
      <div className="min-h-full bg-cinova-bg text-cinova-text">
        <div className="mx-auto max-w-lg px-4 py-16">
          <div className="rounded-2xl border border-cinova-border bg-cinova-card p-8 text-center">
            <AssetSvgIcon name="shield" className="mx-auto block h-11 w-11 text-cinova-gold" />
            <h1 className="font-display mt-4 text-xl font-bold text-cinova-text">Room Access Restricted</h1>
            <p className="mt-2 text-sm text-cinova-secondary-text">{pageError || 'Room could not be opened.'}</p>
            <Link
              to="/dashboard"
              className="btn-primary mt-6 inline-flex min-h-[40px] items-center justify-center rounded-xl px-6 py-2.5 text-sm font-bold"
            >
              Back to Dashboard
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const connectedMemberCount = members.filter((m) =>
    Number(m.user_id) === Number(user?.id) ? socketConnected : Boolean(m.is_connected)
  ).length;

  return (
    <div className="relative min-h-full overflow-x-clip bg-cinova-bg text-cinova-text">
      <div className="mx-auto w-full max-w-[1440px] px-3 py-4 sm:px-5 sm:py-5 xl:px-6">
        {/* Termination Modal */}
        {terminationModal && (
          <div className="modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4">
            <div
              role="dialog"
              aria-modal="true"
              className="w-full max-w-md rounded-2xl border border-cinova-border bg-cinova-card p-7 text-center"
            >
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-cinova-border bg-cinova-elevated text-cinova-gold">
                <AssetSvgIcon name="shield" className="h-6 w-6 text-cinova-gold" />
              </div>
              <h2 className="font-display mt-4 text-xl font-bold text-cinova-text">
                {terminationModal.title}
              </h2>
              <p className="mt-2 text-sm text-cinova-secondary-text">{terminationModal.message}</p>
              <button
                type="button"
                onClick={() => navigate(terminationModal.actionTo, { replace: true })}
                className="btn-primary mt-6 min-h-[42px] w-full rounded-xl py-3 text-sm font-bold"
              >
                {terminationModal.actionLabel}
              </button>
            </div>
          </div>
        )}

        {/* Leave Room Confirmation Modal */}
        <RoomActionConfirmModal
          open={leaveConfirmOpen}
          title="Leave Watch Room?"
          description="You will disconnect from the synced theater. You can rejoin with the room code or invite link while the room remains active."
          cancelLabel="Stay in Room"
          confirmLabel="Leave Room"
          submittingLabel="Leaving..."
          submitting={leavingRoom}
          danger={false}
          svgName="logout"
          onCancel={() => {
            if (!leavingRoom) setLeaveConfirmOpen(false);
          }}
          onConfirm={handleLeaveRoom}
        />

        {/* Close Room Confirmation Modal */}
        <RoomActionConfirmModal
          open={closeConfirmOpen}
          title="Close Watch Room?"
          description="This will end the live session for everyone in the room. Uploaded videos will remain available in Watch History for 7 days."
          cancelLabel="Keep Watching"
          confirmLabel="Yes, Close Room"
          submittingLabel="Closing..."
          submitting={closingRoom}
          danger
          icon={Power}
          onCancel={() => {
            if (!closingRoom) setCloseConfirmOpen(false);
          }}
          onConfirm={handleConfirmCloseRoom}
        />

        {/* Delete Room Confirmation Modal (Host Only) */}
        <RoomActionConfirmModal
          open={deleteConfirmOpen}
          title="Delete Watch Room Permanently?"
          description="This will permanently delete this room, its chat history, and uploaded video files for all participants. Personal Watch History records will be preserved."
          cancelLabel="Cancel"
          confirmLabel="Delete Room"
          submittingLabel="Deleting..."
          submitting={deletingRoom}
          danger
          icon={Trash2}
          onCancel={() => {
            if (!deletingRoom) setDeleteConfirmOpen(false);
          }}
          onConfirm={handleConfirmDeleteRoom}
        />

        {/* Share Room Modal */}
        <ShareRoomModal
          open={shareModalOpen}
          room={room}
          onClose={() => setShareModalOpen(false)}
        />

        {/* Remove Member Confirmation Modal */}
        <RoomActionConfirmModal
          open={Boolean(removeMemberTarget)}
          title="Remove Member from Room?"
          description={
            removeMemberTarget
              ? `${removeMemberTarget.name} will be disconnected immediately and will need host approval to rejoin.`
              : ''
          }
          cancelLabel="Cancel"
          confirmLabel="Remove Member"
          submittingLabel="Removing..."
          submitting={removingMember}
          danger
          svgName="removefriend"
          onCancel={() => {
            if (!removingMember) setRemoveMemberTarget(null);
          }}
          onConfirm={handleConfirmRemoveMember}
        />

        {/* Invite Buddy Modal */}
        {inviteModalOpen && (
          <div
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                setInviteModalOpen(false);
                setInviteBuddyFeedback({ type: '', text: '' });
              }
            }}
            className="modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4"
          >
            <div
              role="dialog"
              aria-modal="true"
              className="w-full max-w-md rounded-2xl border border-cinova-border bg-cinova-card p-5 sm:p-6"
            >
              <div className="flex items-center justify-between gap-3 border-b border-cinova-border-subtle pb-3.5">
                <div>
                  <h2 className="font-display flex items-center gap-2 text-base font-bold text-cinova-text">
                    <AssetSvgIcon name="addfriend" className="h-4 w-4 text-cinova-gold" />
                    Summon Squad Directly
                  </h2>
                  <p className="mt-0.5 text-xs text-cinova-secondary-text">
                    They get an instant pop-in join prompt—zero codes needed.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setInviteModalOpen(false);
                    setInviteBuddyFeedback({ type: '', text: '' });
                  }}
                  aria-label="Close invite modal"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-transparent text-cinova-secondary-text transition-colors hover:border-cinova-border hover:bg-cinova-elevated hover:text-cinova-text"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {inviteBuddyFeedback.text && (
                <div
                  className={`mt-3 rounded-xl border p-2.5 text-xs ${
                    inviteBuddyFeedback.type === 'error'
                      ? 'border-cinova-danger-border bg-cinova-danger-bg text-cinova-danger'
                      : 'border-cinova-success-border bg-cinova-success-bg text-cinova-success'
                  }`}
                >
                  {inviteBuddyFeedback.text}
                </div>
              )}

              <div className="mt-4 max-h-80 space-y-2.5 overflow-y-auto pr-1">
                {buddies.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-cinova-border bg-cinova-secondary p-6 text-center">
                    <AssetSvgIcon name="twopeople" className="mx-auto block h-7 w-7 text-cinova-gold" />
                    <p className="mt-2 text-xs font-semibold text-cinova-text">
                      No squad members added yet
                    </p>
                    <p className="mt-1 text-[11px] text-cinova-secondary-text">
                      Add friends on the Squad page first to invite them with one click.
                    </p>
                    <Link
                      to="/buddies"
                      className="btn-primary mt-3 inline-flex min-h-[36px] items-center justify-center rounded-xl px-4 py-1.5 text-xs font-bold"
                    >
                      Go to Squad
                    </Link>
                  </div>
                ) : (
                  buddies.map((buddy) => {
                    const alreadyInRoom = members.some(
                      (m) => Number(m.user_id) === Number(buddy.user_id)
                    );
                    const alreadyInvited = invitedBuddyIds.has(Number(buddy.user_id));
                    const isInviting = invitingBuddyId === buddy.user_id;

                    return (
                      <div
                        key={buddy.user_id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-cinova-border bg-cinova-secondary p-3"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-cinova-border bg-cinova-elevated text-xs font-bold text-cinova-text">
                            {buddy.avatar ? (
                              <img
                                src={buddy.avatar}
                                alt={buddy.name}
                                className="h-full w-full rounded-full object-cover"
                              />
                            ) : (
                              getInitials(buddy.name)
                            )}
                            <span
                              className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-cinova-secondary ${
                                buddy.is_online ? 'bg-cinova-success' : 'bg-cinova-muted'
                              }`}
                            />
                          </div>
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-cinova-text">
                              {buddy.name}
                            </p>
                            <p
                              className={`text-[11px] ${
                                buddy.is_online ? 'text-cinova-success' : 'text-cinova-muted'
                              }`}
                            >
                              {buddy.is_online ? 'Online' : 'Offline'}
                            </p>
                          </div>
                        </div>

                        {alreadyInRoom ? (
                          <span className="shrink-0 rounded-lg border border-cinova-success-border bg-cinova-success-bg px-2.5 py-1 text-[11px] font-semibold text-cinova-success">
                            In Room
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleInviteBuddy(buddy)}
                            disabled={isInviting}
                            className={`min-h-[34px] shrink-0 rounded-lg px-3 py-1.5 text-[11px] font-bold transition-colors ${
                              alreadyInvited
                                ? 'border border-cinova-success-border bg-cinova-success-bg text-cinova-success hover:bg-cinova-success-bg'
                                : 'bg-cinova-gold text-cinova-on-gold hover:bg-cinova-gold'
                            } disabled:opacity-50`}
                          >
                            {isInviting ? 'Sending...' : alreadyInvited ? 'Invited ✓' : 'Invite'}
                          </button>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        )}

        {/* Room Header Control Bar */}
        <header className="mb-4 rounded-2xl border border-cinova-border bg-cinova-card px-4 py-3.5 sm:mb-5 sm:px-6 sm:py-4">
          <div className="flex flex-col gap-3.5 lg:flex-row lg:items-center lg:justify-between lg:gap-4">
            {/* Left: Back Button, Title, Actual Sync Status, Host & Participant Metadata */}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
                <button
                  type="button"
                  onClick={handleBackNavigation}
                  aria-label="Back to previous page"
                  title="Back"
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-cinova-border bg-cinova-elevated text-cinova-text transition-colors hover:border-cinova-gold hover:bg-cinova-gold hover:text-cinova-on-gold"
                >
                  <ArrowLeft className="h-4 w-4 text-cinova-gold" />
                </button>
                <h1
                  title={room.title}
                  className="font-display max-w-full truncate text-base font-bold tracking-tight text-cinova-text sm:text-xl"
                >
                  {room.title}
                </h1>
                <span
                  className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                    room.visibility === 'public'
                      ? 'border-cinova-success-border bg-cinova-success-bg text-cinova-success'
                      : 'border-cinova-border bg-cinova-elevated text-cinova-secondary-text'
                  }`}
                >
                  {room.visibility === 'public' ? (
                    <Globe className="h-3 w-3" />
                  ) : (
                    <Lock className="h-3 w-3" />
                  )}
                  {room.visibility === 'public' ? 'Public' : 'Private'}
                </span>
                <span
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                    socketConnected
                      ? 'border-cinova-border bg-cinova-elevated text-cinova-text'
                      : 'border-cinova-warning-border bg-cinova-warning-bg text-cinova-warning'
                  }`}
                >
                  {socketConnected ? (
                    <>
                      <span className="h-1.5 w-1.5 rounded-full bg-cinova-success" />
                      <Wifi className="h-3 w-3 text-cinova-success" />
                      <span>Synced</span>
                    </>
                  ) : (
                    <>
                      <WifiOff className="h-3 w-3" />
                      <span>Reconnecting</span>
                    </>
                  )}
                </span>
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-cinova-border bg-cinova-secondary px-2.5 py-1 text-cinova-secondary-text">
                  <AssetSvgIcon name="host" className="h-3.5 w-3.5 text-cinova-gold" />
                  Host:{' '}
                  <span className="font-semibold text-cinova-text">
                    {room.creator_name}
                    {isCreator ? ' (You)' : ''}
                  </span>
                </span>

                <span className="inline-flex items-center gap-1.5 rounded-lg border border-cinova-border bg-cinova-secondary px-2.5 py-1 text-cinova-text">
                  <AssetSvgIcon name="twopeople" className="h-3.5 w-3.5 text-cinova-gold" />
                  <span>
                    {members.length} joined
                  </span>
                  <span className="text-cinova-muted">•</span>
                  <span className="font-semibold text-cinova-success">
                    {connectedMemberCount} online
                  </span>
                  <span className="hidden text-cinova-muted sm:inline">•</span>
                  <span className="hidden text-cinova-muted sm:inline">
                    ∞ Unlimited
                  </span>
                </span>
              </div>
            </div>

            {/* Right: Room Code, Invite, Link, Leave & Close Actions */}
            <div className="flex flex-wrap items-center gap-2 lg:justify-end">
              {copyToast && (
                <span
                  role="status"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-cinova-success-border bg-cinova-success-bg px-3 py-2 text-xs font-semibold text-cinova-success"
                >
                  <Check className="h-3.5 w-3.5 text-cinova-success" />
                  {copyToast}
                </span>
              )}

              <button
                type="button"
                onClick={handleCopyCode}
                title="Copy Room Code"
                className="inline-flex min-h-[38px] items-center gap-2 rounded-xl border border-cinova-border bg-cinova-secondary px-3 py-2 text-xs transition-colors hover:border-cinova-gold"
              >
                <span className="text-cinova-secondary-text">Code:</span>
                <span className="font-mono font-bold text-cinova-text">
                  {copiedCode ? 'Copied!' : room.room_code}
                </span>
                {copiedCode ? (
                  <Check className="h-3.5 w-3.5 text-cinova-success" />
                ) : (
                  <AssetSvgIcon name="copy" className="h-3.5 w-3.5 text-cinova-gold" />
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  setInviteBuddyFeedback({ type: '', text: '' });
                  setInviteModalOpen(true);
                }}
                className="btn-primary inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold"
              >
                <AssetSvgIcon name="addfriend" className="h-3.5 w-3.5 text-cinova-on-gold" />
                Invite Friend
              </button>

              <button
                type="button"
                onClick={() => setShareModalOpen(true)}
                className="btn-primary inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold"
              >
                <Share2 className="h-3.5 w-3.5" />
                Share Room
              </button>

              <button
                type="button"
                onClick={handleCopyInvite}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-cinova-border bg-cinova-elevated px-3.5 py-2 text-xs font-semibold text-cinova-text transition-colors hover:border-cinova-gold hover:bg-cinova-gold hover:text-cinova-on-gold"
              >
                {copiedInvite ? (
                  <Check className="h-3.5 w-3.5 text-cinova-success" />
                ) : (
                  <AssetSvgIcon name="copy" className="h-3.5 w-3.5 text-cinova-secondary-text" />
                )}
                {copiedInvite ? 'Link Copied!' : 'Copy Link'}
              </button>

              <button
                type="button"
                onClick={() => setLeaveConfirmOpen(true)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-cinova-border bg-transparent px-3.5 py-2 text-xs font-semibold text-cinova-secondary-text transition-colors hover:bg-cinova-elevated hover:text-cinova-text"
              >
                <AssetSvgIcon name="logout" className="h-3.5 w-3.5" />
                Leave
              </button>

              {isCreator && (
                <>
                  <button
                    type="button"
                    onClick={() => setCloseConfirmOpen(true)}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-cinova-warning-border bg-cinova-warning-bg px-3.5 py-2 text-xs font-bold text-cinova-warning transition-colors hover:bg-cinova-warning-bg"
                    title="Close room (keeps videos 7 days in Watch History)"
                  >
                    <Power className="h-3.5 w-3.5" />
                    Close
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteConfirmOpen(true)}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-cinova-danger-border bg-cinova-danger-bg px-3.5 py-2 text-xs font-bold text-cinova-danger transition-colors hover:bg-cinova-danger-bg"
                    title="Permanently delete room"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </button>
                </>
              )}
            </div>
          </div>
        </header>

        {actionError && (
          <div className="mb-4 flex items-center justify-between gap-2 rounded-xl border border-cinova-danger-border bg-cinova-danger-bg px-4 py-3 text-xs text-cinova-danger">
            <span className="flex items-center gap-2">
              <AssetSvgIcon name="info" className="h-4 w-4 text-cinova-danger" />
              {actionError}
            </span>
            <button
              type="button"
              onClick={() => setActionError('')}
              className="rounded p-1 text-cinova-danger hover-tint"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Main Layout: Theater + Independent Scrollable Chat Sidebar */}
        <div className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-12 lg:items-start xl:gap-6">
          {/* Player & Readiness (Row 1 Left on desktop, Top on mobile) */}
          <div className="order-1 flex min-w-0 flex-col gap-4 sm:gap-5 lg:col-span-8">
            {/* Synchronized Player Card */}
            <div
              ref={playerContainerRef}
              onMouseMove={showControlsTemporarily}
              onTouchStart={showControlsTemporarily}
              className={`cinema-player-container theater-scope overflow-hidden ${
                isFullscreen
                  ? 'fixed inset-0 z-[100] m-0 flex h-[100dvh] w-screen items-center justify-center rounded-none border-0 bg-black'
                  : 'rounded-xl border border-cinova-border bg-[#0b0b0b]'
              }`}
            >
              {playbackState?.source_type === 'external' &&
              playbackState?.platform_id === 'youtube' &&
              playbackState?.embed_supported &&
              playbackState?.external_video_id ? (
                <YouTubeSyncPlayer
                  videoId={playbackState.external_video_id}
                  externalUrl={playbackState.external_url}
                  title={playbackState.external_title}
                  playbackState={playbackState}
                  onPlaybackAction={handleExternalPlaybackAction}
                  onSyncRequest={handleManualSyncRequest}
                  isFullscreen={isFullscreen}
                  onToggleFullscreen={toggleFullscreen}
                  syncNotice={syncNotice}
                  socketConnected={socketConnected}
                  fullscreenChatOpen={fullscreenChatOpen}
                  onToggleFullscreenChat={() => setFullscreenChatOpen((v) => !v)}
                  unreadChat={unreadChat}
                  onProgress={saveYouTubeProgress}
                />
              ) : playbackState?.source_type === 'external' && playbackState?.external_url ? (
                (() => {
                  const extPlatform = PLATFORM_BY_ID[playbackState.platform_id];
                  return (
                    <div className="relative flex aspect-video flex-col items-center justify-center overflow-hidden bg-cinova-secondary p-6 text-center sm:p-10">
                      <div className="relative flex max-w-xl flex-col items-center">
                        <div className="mb-3 rounded-2xl border border-cinova-border bg-cinova-card px-5 py-3">
                          <PlatformLogo platformId={playbackState.platform_id} />
                        </div>

                        <h2 className="font-display text-lg font-bold text-cinova-text sm:text-xl">
                          {playbackState.external_title ||
                            `${playbackState.platform_name || 'Streaming'} Watch Link Shared`}
                        </h2>

                        <p className="mt-2 max-w-full truncate rounded-xl border border-cinova-border bg-cinova-card px-3.5 py-1.5 font-mono text-[11px] text-cinova-secondary-text">
                          {playbackState.external_url}
                        </p>

                        <div className="mt-4 flex items-start gap-2 rounded-2xl border border-cinova-warning-border bg-cinova-warning-bg px-4 py-3 text-left text-xs leading-relaxed text-cinova-warning">
                          <AssetSvgIcon name="info" className="mt-0.5 h-4 w-4 text-cinova-warning" />
                          <span>
                            {extPlatform?.limitationMessage ||
                              `Embedded synchronized playback is not supported by ${
                                playbackState.platform_name || 'this platform'
                              }. Open the official link below to watch.`}
                          </span>
                        </div>

                        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                          <a
                            href={playbackState.external_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="btn-primary inline-flex items-center gap-2 rounded-xl px-6 py-3 text-xs font-bold"
                          >
                            <AssetSvgIcon name="sitenavigate" className="h-4 w-4 text-cinova-text" />
                            Open {playbackState.platform_name || 'Platform'}
                          </a>
                          <button
                            type="button"
                            onClick={() => handleCopyExternalUrl(playbackState.external_url)}
                            className="inline-flex items-center gap-2 rounded-xl border border-cinova-border bg-cinova-elevated px-5 py-3 text-xs font-bold text-cinova-text transition-colors hover:border-cinova-gold hover:bg-cinova-gold hover:text-cinova-on-gold"
                          >
                            {copiedExternalUrl ? (
                              <Check className="h-4 w-4 text-cinova-success" />
                            ) : (
                              <AssetSvgIcon name="copy" className="h-4 w-4 text-cinova-secondary-text" />
                            )}
                            {copiedExternalUrl ? 'Copied Successfully!' : 'Copy Link'}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })()
              ) : currentVideo ? (
                <div className={isFullscreen ? 'relative flex h-full w-full flex-col bg-black' : 'w-full'}>
                  {/* Non-fullscreen Top Media & Sync Header */}
                  {!isFullscreen && (
                    <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-cinova-border bg-cinova-card px-4 py-2.5">
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-cinova-border bg-cinova-elevated text-cinova-gold">
                          <AssetSvgIcon name="movie" className="h-4 w-4 text-cinova-gold" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p
                              title={currentVideo.title}
                              className="truncate text-xs font-bold text-cinova-text"
                            >
                              {currentVideo.title}
                            </p>
                            <PlayerSyncBadge
                              status={videoSyncStatus}
                              labelOverride={videoSyncBadgeOverride}
                            />
                          </div>
                          <p className="mt-0.5 truncate text-[11px] text-cinova-secondary-text">
                            Uploaded by {currentVideo.uploader_name}
                            {duration > 0 ? ` · ${formatDuration(duration)}` : ''}
                            {currentVideo.file_size ? ` · ${formatFileSize(currentVideo.file_size)}` : ''}
                          </p>
                        </div>
                      </div>

                      <div className="text-[11px] font-medium text-cinova-secondary-text">
                        {readyCount}/{readiness.length} Ready
                      </div>
                    </div>
                  )}

                  {/* 16:9 Video Viewport */}
                  <div
                    className={
                      isFullscreen
                        ? 'relative flex h-full w-full items-center justify-center bg-black'
                        : 'relative aspect-video w-full bg-black'
                    }
                  >
                    <video
                      ref={videoRef}
                      key={`${currentVideo.id}-${videoReloadKey}`}
                      src={signedStreamUrl || undefined}
                      playsInline
                      muted={isMuted}
                      onLoadStart={() => {
                        setVideoLoading(true);
                        setVideoError('');
                      }}
                      onLoadedMetadata={handleLoadedMetadata}
                      onLoadedData={() => {
                        setVideoLoading(false);
                        setVideoBuffering(false);
                      }}
                      onCanPlay={() => {
                        setVideoLoading(false);
                        setVideoBuffering(false);
                        setVideoError('');
                      }}
                      onWaiting={() => setVideoBuffering(true)}
                      onStalled={() => {
                        if (playbackStateRef.current?.is_playing) {
                          setVideoBuffering(true);
                        }
                      }}
                      onPlaying={() => {
                        setVideoLoading(false);
                        setVideoBuffering(false);
                        setAutoplayBlocked(false);
                        setPlaybackDriftHigh(false);
                      }}
                      onPause={() => setVideoBuffering(false)}
                      onSeeking={() => setVideoBuffering(true)}
                      onSeeked={() => setVideoBuffering(false)}
                      onProgress={() => {
                        const el = videoRef.current;
                        if (!el || !el.duration || !el.buffered?.length) return;
                        try {
                          const end = el.buffered.end(el.buffered.length - 1);
                          setBufferedPercent(
                            Math.min(100, Math.max(0, (end / el.duration) * 100))
                          );
                        } catch {
                          // Ignore out-of-range TimeRanges errors
                        }
                      }}
                      onError={() => {
                        const el = videoRef.current;
                        const code = el?.error?.code;
                        const msg =
                          code === 1
                            ? 'Playback loading was interrupted. Tap Retry Stream to reload.'
                            : code === 2
                            ? 'Network interruption while streaming this video. Check your connection and retry.'
                            : code === 3
                            ? 'This video encountered a playback decode error in your browser.'
                            : code === 4
                            ? 'This video stream is unavailable (it may have expired after 7 days or use an unsupported codec).'
                            : 'Unable to load this video stream right now.';
                        setVideoLoading(false);
                        setVideoBuffering(false);
                        setAutoplayBlocked(false);
                        setVideoError(msg);
                      }}
                      onTimeUpdate={() => {
                        const el = videoRef.current;
                        if (el) {
                          // Never snap the slider back while the user is dragging it
                          if (!isSeekingRef.current) {
                            setCurrentTime(el.currentTime);
                          }
                          const st = playbackStateRef.current;
                          if (
                            !isSeekingRef.current &&
                            Date.now() >= seekLockUntilRef.current &&
                            st?.is_playing &&
                            st.video_id &&
                            !el.paused
                          ) {
                            const basePos =
                              st.computed_position_seconds !== undefined
                                ? Number(st.computed_position_seconds)
                                : Number(st.position_seconds || 0);
                            const elapsed = Math.max(
                              0,
                              (Date.now() - Number(st.server_timestamp || Date.now())) / 1000
                            );
                            const expected = basePos + elapsed;
                            setPlaybackDriftHigh(Math.abs(el.currentTime - expected) > 1.8);
                          } else {
                            setPlaybackDriftHigh(false);
                          }
                        }
                        savePersonalProgress(false);
                      }}
                      onEnded={() => {
                        setVideoBuffering(false);
                        savePersonalProgress(true);
                        const st = playbackStateRef.current;
                        const activeVid = Number(st?.video_id || playbackState?.video_id || 0);
                        const activeVer = Number(st?.version ?? playbackState?.version ?? 0);
                        const emitKey = `${activeVid}:${activeVer}`;
                        if (activeVid && endedEmittedKeyRef.current !== emitKey) {
                          endedEmittedKeyRef.current = emitKey;
                          getSocket()?.emit('playback:ended', {
                            roomId: Number(roomId),
                            videoId: activeVid,
                            version: activeVer,
                          });
                        }
                      }}
                      onClick={(e) => {
                        if (videoError || videoLoading) return;
                        handleVideoSurfaceTap(e, {
                          onSeekDelta: handleRelativeSeek,
                          onTogglePlay: () =>
                            handlePlaybackAction(playbackState?.is_playing ? 'pause' : 'play'),
                        });
                      }}
                      className="h-full w-full cursor-pointer bg-black object-contain select-none"
                    />

                    {/* YouTube-Style Center Play/Pause + Double-Tap ±10s Overlay */}
                    <VideoOverlayControls
                      isPlaying={Boolean(playbackState?.is_playing)}
                      controlsVisible={controlsVisible}
                      skipFeedback={skipFeedback}
                      disabled={autoplayBlocked || videoLoading || Boolean(videoError)}
                      onTogglePlay={() => {
                        showControlsTemporarily();
                        handlePlaybackAction(playbackState?.is_playing ? 'pause' : 'play');
                      }}
                    />

                    {/* Fullscreen Top Bar (Title + Live Sync Status + Chat + Exit Full Screen) */}
                    {isFullscreen && (
                      <div
                        className={`absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-3 border-b border-cinova-border bg-cinova-card/95 px-4 py-3 transition-opacity duration-300 ${
                          controlsVisible ? 'opacity-100' : 'pointer-events-none opacity-0'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-bold text-cinova-text">
                              {currentVideo.title}
                            </p>
                            <p className="truncate text-[11px] text-cinova-secondary-text">{room.title}</p>
                          </div>
                          <PlayerSyncBadge
                            status={videoSyncStatus}
                            labelOverride={videoSyncBadgeOverride}
                          />
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setFullscreenChatOpen((v) => !v);
                            }}
                            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
                              fullscreenChatOpen
                                ? 'border-cinova-gold bg-cinova-gold text-cinova-on-gold'
                                : 'border-cinova-border bg-cinova-elevated text-[#F5F3EE] hover:border-cinova-gold hover:bg-cinova-gold hover:text-cinova-on-gold'
                            }`}
                          >
                            <AssetSvgIcon name="chat" className="h-3.5 w-3.5 text-cinova-gold" />
                            <span>Chat</span>
                            {unreadChat > 0 && !fullscreenChatOpen && (
                              <span className="rounded-full bg-cinova-gold px-1.5 py-0.5 font-mono text-[10px] font-bold text-cinova-on-gold">
                                {unreadChat}
                              </span>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={toggleFullscreen}
                            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-cinova-border bg-cinova-elevated px-3 py-1.5 text-xs font-semibold text-cinova-text transition-colors hover:border-cinova-gold hover:bg-cinova-gold hover:text-cinova-on-gold"
                          >
                            <Minimize className="h-3.5 w-3.5" />
                            <span>Exit Full Screen</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Initial Media Loading Overlay */}
                    {videoLoading && !videoError && (
                      <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-cinova-secondary p-6 text-center">
                        <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-cinova-border bg-cinova-elevated text-cinova-gold">
                          <Loader2 className="h-6 w-6 animate-spin" />
                        </div>
                        <p className="font-display mt-4 text-sm font-bold text-cinova-text">
                          Loading Video Stream...
                        </p>
                        <p className="mt-1 max-w-sm truncate text-xs text-cinova-secondary-text">
                          {currentVideo.title}
                        </p>
                      </div>
                    )}

                    {/* Non-blocking Buffering Pill */}
                    {!videoLoading && !videoError && !autoplayBlocked && videoBuffering && (
                      <div
                        className={`pointer-events-none absolute right-4 z-20 inline-flex items-center gap-2 rounded-full border border-cinova-gold bg-cinova-card px-3.5 py-1.5 text-xs font-semibold text-cinova-text ${
                          isFullscreen ? 'top-16' : 'top-4'
                        }`}
                      >
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-cinova-gold" />
                        <span>Buffering stream...</span>
                      </div>
                    )}

                    {/* Stream Error State Overlay */}
                    {videoError && (
                      <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-cinova-card p-6 text-center">
                        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-cinova-danger-border bg-cinova-danger-bg text-cinova-danger">
                          <AssetSvgIcon name="info" className="h-6 w-6 text-cinova-danger" />
                        </div>
                        <h3 className="font-display text-base font-bold text-cinova-text">
                          Unable to Play Video
                        </h3>
                        <p className="mt-2 max-w-md text-xs leading-relaxed text-cinova-secondary-text">
                          {videoError}
                        </p>
                        <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                          <button
                            type="button"
                            onClick={handleRetryVideoStream}
                            className="btn-primary inline-flex items-center gap-1.5 rounded-xl px-5 py-2.5 text-xs font-bold"
                          >
                            <AssetSvgIcon name="sync" className="h-3.5 w-3.5 text-cinova-text" />
                            Retry Stream
                          </button>
                          <button
                            type="button"
                            onClick={() => jumpToMediaTab('queue')}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-cinova-border bg-cinova-elevated px-4 py-2.5 text-xs font-semibold text-cinova-text transition-colors hover:border-cinova-gold hover:bg-cinova-gold hover:text-cinova-on-gold"
                          >
                            <AssetSvgIcon name="movie" className="h-3.5 w-3.5 text-cinova-gold" />
                            Choose Another Video
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Sync Notification Toast */}
                    {syncNotice && (
                      <div
                        className={`pointer-events-none absolute left-4 z-20 rounded-full border border-cinova-border bg-cinova-card px-3.5 py-1.5 text-xs font-semibold text-cinova-text ${
                          isFullscreen ? 'top-16' : 'top-4'
                        }`}
                      >
                        {syncNotice}
                      </div>
                    )}

                    {/* Browser Blocked Autoplay Fallback Overlay */}
                    {autoplayBlocked && !videoError && (
                      <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-black/90 p-5 text-center">
                        <div className="max-w-sm rounded-2xl border border-cinova-border bg-cinova-card p-6">
                          <p className="font-display text-sm font-bold text-cinova-text">
                            Browser Paused Autoplay
                          </p>
                          <p className="mt-1.5 text-xs leading-relaxed text-cinova-secondary-text">
                            Tap below to start playback and lock sync with the room.
                          </p>
                          <button
                            type="button"
                            onClick={handleManualPlay}
                            className="btn-primary mt-4 inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-bold"
                          >
                            <AssetSvgIcon name="playbold" className="h-4 w-4 text-cinova-text" />
                            Manual Play &amp; Sync
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Custom Synchronized Controls Bar */}
                    {!videoError && (
                      <div
                        onMouseEnter={showControlsTemporarily}
                        onTouchStart={(e) => {
                          e.stopPropagation();
                          showControlsTemporarily();
                        }}
                        onClick={(e) => e.stopPropagation()}
                        className={`absolute inset-x-0 bottom-0 z-20 border-t border-cinova-border bg-cinova-secondary/95 px-2.5 pb-2 pt-2 transition-opacity duration-300 sm:px-5 sm:pb-3.5 sm:pt-3 ${
                          controlsVisible || !playbackState?.is_playing
                            ? 'opacity-100'
                            : 'pointer-events-none opacity-0'
                        }`}
                      >
                        {/* Seek Bar */}
                        {(() => {
                          const playedPct =
                            duration > 0
                              ? Math.min(100, Math.max(0, (currentTime / duration) * 100))
                              : 0;
                          const safeBufPct = Math.max(playedPct, bufferedPercent);
                          return (
                            <div className="mb-1.5 flex items-center gap-2 sm:mb-2.5 sm:gap-3">
                              <span className="w-10 text-right font-mono text-[11px] text-cinova-text sm:w-12 sm:text-xs">
                                {formatDuration(currentTime)}
                              </span>
                              <input
                                type="range"
                                aria-label="Seek video timeline"
                                min={0}
                                max={duration || 100}
                                step={0.5}
                                disabled={videoLoading}
                                value={Math.min(currentTime, duration || 100)}
                                style={{
                                  background: `linear-gradient(to right, #C5A45D 0%, #C5A45D ${playedPct}%, #475569 ${playedPct}%, #475569 ${safeBufPct}%, #282621 ${safeBufPct}%, #282621 100%)`,
                                }}
                                onPointerDown={() => {
                                  isSeekingRef.current = true;
                                  seekLockUntilRef.current = Date.now() + 5000;
                                }}
                                onTouchStart={() => {
                                  isSeekingRef.current = true;
                                  seekLockUntilRef.current = Date.now() + 5000;
                                }}
                                onChange={(e) => {
                                  showControlsTemporarily();
                                  isSeekingRef.current = true;
                                  seekLockUntilRef.current = Date.now() + 5000;
                                  const target = Number(e.target.value);
                                  seekPreviewRef.current = target;
                                  setCurrentTime(target);
                                }}
                                onPointerUp={(e) => {
                                  const target = seekPreviewRef.current ?? Number(e.currentTarget.value);
                                  commitUploadedSeek(target);
                                }}
                                onMouseUp={(e) => {
                                  const target = seekPreviewRef.current ?? Number(e.currentTarget.value);
                                  commitUploadedSeek(target);
                                }}
                                onTouchEnd={(e) => {
                                  const target = seekPreviewRef.current ?? Number(e.currentTarget.value);
                                  commitUploadedSeek(target);
                                }}
                                onKeyUp={(e) => {
                                  if (['ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown'].includes(e.key)) {
                                    commitUploadedSeek(Number(e.currentTarget.value));
                                  }
                                }}
                                className="cinema-slider flex-1 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
                              />
                              <span className="w-10 font-mono text-[11px] text-cinova-secondary-text sm:w-12 sm:text-xs">
                                {formatDuration(duration)}
                              </span>
                            </div>
                          );
                        })()}

                        <div className="flex items-center justify-between gap-1.5 sm:gap-3">
                          <div className="flex items-center gap-1 sm:gap-2">
                            <button
                              type="button"
                              disabled={videoLoading}
                              onClick={() => {
                                showControlsTemporarily();
                                handlePlaybackAction(playbackState?.is_playing ? 'pause' : 'play');
                              }}
                              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-cinova-gold px-2.5 py-1.5 text-xs font-bold text-cinova-on-gold transition-colors hover:bg-cinova-gold disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-[38px] sm:px-4 sm:py-2"
                            >
                              {playbackState?.is_playing ? (
                                <>
                                  <Pause className="h-3.5 w-3.5 fill-current" />
                                  <span className="sm:hidden">Pause</span>
                                  <span className="hidden sm:inline">Pause All</span>
                                </>
                              ) : (
                                <>
                                  <AssetSvgIcon name="playbold" className="h-3.5 w-3.5 text-cinova-text" />
                                  <span className="sm:hidden">Play</span>
                                  <span className="hidden sm:inline">Play All</span>
                                </>
                              )}
                            </button>

                            <button
                              type="button"
                              disabled={videoLoading}
                              onClick={() => {
                                showControlsTemporarily();
                                handleRelativeSeek(-10);
                              }}
                              title="Backward 10 seconds for all"
                              aria-label="Rewind 10 seconds"
                              className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center gap-1 rounded-xl border border-cinova-border bg-cinova-elevated px-2 py-1.5 text-xs font-semibold text-cinova-text transition-colors hover:border-cinova-gold hover:bg-cinova-gold hover:text-cinova-on-gold disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-[38px] sm:px-2.5 sm:py-2"
                            >
                              <AssetSvgIcon name="backword" className="h-4 w-4 text-cinova-gold" />
                              <span className="hidden sm:inline">-10s</span>
                            </button>

                            <button
                              type="button"
                              disabled={videoLoading}
                              onClick={() => {
                                showControlsTemporarily();
                                handleRelativeSeek(10);
                              }}
                              title="Forward 10 seconds for all"
                              aria-label="Forward 10 seconds"
                              className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center gap-1 rounded-xl border border-cinova-border bg-cinova-elevated px-2 py-1.5 text-xs font-semibold text-cinova-text transition-colors hover:border-cinova-gold hover:bg-cinova-gold hover:text-cinova-on-gold disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-[38px] sm:px-2.5 sm:py-2"
                            >
                              <span className="hidden sm:inline">+10s</span>
                              <AssetSvgIcon name="forword" className="h-4 w-4 text-cinova-gold" />
                            </button>

                            <button
                              type="button"
                              disabled={!socketConnected}
                              onClick={() => {
                                showControlsTemporarily();
                                handleManualSyncRequest();
                              }}
                              title={
                                socketConnected
                                  ? 'Resync with room'
                                  : 'Waiting for room socket connection'
                              }
                              aria-label="Resync with room"
                              className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center gap-1.5 rounded-xl border border-cinova-border bg-cinova-elevated px-2 py-1.5 text-xs font-semibold text-cinova-text transition-colors hover:border-cinova-gold hover:bg-cinova-gold hover:text-cinova-on-gold disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-[38px] sm:px-3 sm:py-2"
                            >
                              <AssetSvgIcon
                                name="sync"
                                className={`h-3.5 w-3.5 text-cinova-gold ${
                                  syncPending ? 'animate-spin' : ''
                                }`}
                              />
                              <span className="hidden sm:inline">
                                {syncPending ? 'Syncing...' : 'Sync'}
                              </span>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                showControlsTemporarily();
                                setIsMuted((m) => !m);
                              }}
                              aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
                              className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-xl border border-transparent p-2 text-cinova-secondary-text transition-colors hover:border-cinova-border hover:bg-cinova-elevated hover:text-cinova-text sm:min-h-[38px]"
                              title={isMuted ? 'Unmute' : 'Mute'}
                            >
                              {isMuted ? (
                                <VolumeX className="h-4 w-4" />
                              ) : (
                                <Volume2 className="h-4 w-4" />
                              )}
                            </button>
                            <input
                              type="range"
                              aria-label="Volume"
                              min={0}
                              max={1}
                              step={0.05}
                              value={isMuted ? 0 : volume}
                              onChange={(e) => {
                                showControlsTemporarily();
                                const v = Number(e.target.value);
                                setVolume(v);
                                setIsMuted(v === 0);
                                if (videoRef.current) videoRef.current.volume = v;
                              }}
                              className={`cinema-slider ${
                                isFullscreen ? 'hidden w-20 sm:block sm:w-24' : 'hidden w-20 md:block'
                              }`}
                            />
                          </div>

                          <div className="flex items-center gap-1 sm:gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                showControlsTemporarily();
                                handleToggleReady();
                              }}
                              className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-bold transition-colors sm:min-h-[38px] sm:px-3.5 sm:py-2 ${
                                myReadiness?.is_ready
                                  ? 'border-cinova-success-border bg-cinova-success-bg text-cinova-success'
                                  : 'border-cinova-border bg-cinova-elevated text-cinova-text hover:border-cinova-gold hover:bg-cinova-gold hover:text-cinova-on-gold'
                              }`}
                            >
                              <AssetSvgIcon name="done" className="h-3.5 w-3.5" />
                              <span className="sm:hidden">
                                {myReadiness?.is_ready ? 'Ready ✓' : 'Ready'}
                              </span>
                              <span className="hidden sm:inline">
                                {myReadiness?.is_ready ? "I'm Ready ✓" : "I'm Ready"}
                              </span>
                            </button>

                            <button
                              type="button"
                              onClick={toggleFullscreen}
                              className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-xl border border-cinova-border bg-cinova-elevated p-2 text-cinova-text transition-colors hover:border-cinova-gold hover:bg-cinova-gold hover:text-cinova-on-gold sm:min-h-[38px]"
                              title={isFullscreen ? 'Exit Full Screen (Esc)' : 'Full Screen'}
                              aria-label={isFullscreen ? 'Exit Full Screen' : 'Enter Full Screen'}
                            >
                              {isFullscreen ? (
                                <Minimize className="h-4 w-4" />
                              ) : (
                                <Maximize className="h-4 w-4" />
                              )}
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="w-full">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-cinova-border bg-cinova-card px-4 py-2.5">
                    <span className="font-display text-xs font-bold text-cinova-text">
                      Theater Screen
                    </span>
                    <PlayerSyncBadge status={socketConnected ? 'idle' : 'reconnecting'} />
                  </div>
                  <div className="relative flex aspect-video flex-col items-center justify-center overflow-hidden bg-cinova-secondary p-6 text-center sm:p-8">
                    <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-cinova-border bg-cinova-elevated text-cinova-gold sm:h-16 sm:w-16">
                      <AssetSvgIcon name="movie" className="h-7 w-7 text-cinova-gold sm:h-8 sm:w-8" />
                    </div>
                    <h2 className="font-display mt-4 text-base font-bold text-cinova-text sm:text-lg">
                      Theater Screen Ready — Pick Something to Watch
                    </h2>
                    <p className="mt-1.5 max-w-md text-xs leading-relaxed text-cinova-secondary-text">
                      {room.visibility === 'public'
                        ? 'Paste a YouTube link below to start synchronized playback together.'
                        : 'Upload a video file from your device or paste a YouTube link below to start synchronized playback together.'}
                    </p>
                    <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                      {room.visibility !== 'public' && (
                        <button
                          type="button"
                          onClick={() => jumpToMediaTab('queue')}
                          className="btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-bold"
                        >
                          <AssetSvgIcon name="upload" className="h-3.5 w-3.5 text-cinova-on-gold" />
                          Upload Video
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => jumpToMediaTab('platforms')}
                        className={`${
                          room.visibility === 'public'
                            ? 'btn-primary'
                            : 'border border-cinova-border bg-cinova-elevated text-cinova-text hover:border-cinova-gold hover:bg-cinova-gold hover:text-cinova-on-gold'
                        } inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-bold transition-colors`}
                      >
                        <AssetSvgIcon
                          name="tv"
                          className={`h-3.5 w-3.5 ${
                            room.visibility === 'public' ? 'text-cinova-on-gold' : 'text-cinova-gold'
                          }`}
                        />
                        Watch YouTube
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Slideable Floating Call Corner & Chat Dashboard inside Fullscreen Top Layer */}
              <FullscreenCompanionOverlay
                isFullscreen={isFullscreen}
                chatOpen={fullscreenChatOpen}
                onSetChatOpen={setFullscreenChatOpen}
                chatMessages={chatMessages}
                chatInput={chatInput}
                onChatInputChange={setChatInput}
                onSendChat={handleSendChat}
                onSendReaction={sendChatText}
                sendingChat={sendingChat}
                chatError={chatError}
                onDismissChatError={() => setChatError('')}
                socketConnected={socketConnected}
                unreadChat={unreadChat}
                onClearUnread={() => setUnreadChat(0)}
                members={members}
                chatReadWatermarks={chatReadWatermarks}
                chatDeliveryWatermarks={chatDeliveryWatermarks}
              />
            </div>

            {/* Playback Readiness Strip */}
            {currentVideo && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-cinova-border bg-cinova-card px-5 py-3.5">
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-cinova-text">
                    Now Loaded: {currentVideo.title}
                  </p>
                  <p className="text-xs text-cinova-secondary-text">
                    Playback Readiness: {readyCount} of {readiness.length} member(s) ready
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {readiness.map((r) => (
                    <span
                      key={r.user_id}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold ${
                        r.is_ready
                          ? 'border border-cinova-success-border bg-cinova-success-bg text-cinova-success'
                          : 'border border-cinova-border bg-cinova-secondary text-cinova-secondary-text'
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          r.is_ready ? 'bg-cinova-success' : 'bg-cinova-muted'
                        }`}
                      />
                      {r.name}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Media Source Switcher: Upload & Queue vs Streaming Platforms (Row 2 Left on desktop, Below Chat on mobile) */}
          <div ref={mediaSectionRef} className="order-3 min-w-0 space-y-4 lg:col-span-8">
              {room.visibility === 'public' ? (
                <div className="rounded-2xl border border-cinova-border bg-cinova-card px-4 py-3 text-xs text-cinova-secondary-text">
                  <span className="font-semibold text-cinova-text">Public Room:</span> Synchronized YouTube playback only. File uploads are enabled in Private Rooms.
                </div>
              ) : null}
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="inline-flex w-full flex-wrap gap-1.5 rounded-2xl border border-cinova-border bg-cinova-card p-1.5 sm:w-auto">
                  {room.visibility !== 'public' && (
                    <button
                      type="button"
                      onClick={() => setActiveMediaTab('queue')}
                      className={`flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition-colors sm:flex-initial sm:px-4 ${
                        activeMediaTab === 'queue'
                          ? 'bg-cinova-gold text-cinova-on-gold'
                          : 'border border-transparent text-cinova-secondary-text hover:bg-cinova-elevated hover:text-cinova-text'
                      }`}
                    >
                      <AssetSvgIcon name="upload" className="h-3.5 w-3.5" />
                      <span>Upload &amp; Queue ({videos.length})</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setActiveMediaTab('platforms')}
                    className={`flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition-colors sm:flex-initial sm:px-4 ${
                      activeMediaTab === 'platforms' || room.visibility === 'public'
                        ? 'bg-cinova-gold text-cinova-on-gold'
                        : 'border border-transparent text-cinova-secondary-text hover:bg-cinova-elevated hover:text-cinova-text'
                    }`}
                  >
                    <AssetSvgIcon name="tv" className="h-3.5 w-3.5" />
                    <span>{room.visibility === 'public' ? 'YouTube Video Controls' : 'YouTube & Streaming Platforms'}</span>
                  </button>
                </div>

                {/* Mobile & Tablet Quick Jump to Squad Comms */}
                <button
                  type="button"
                  onClick={() =>
                    commsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                  }
                  className="inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl border border-cinova-border bg-cinova-card px-4 py-2 text-xs font-bold text-cinova-text transition-colors hover:border-cinova-gold hover:bg-cinova-elevated sm:w-auto lg:hidden"
                >
                  <AssetSvgIcon name="chat" className="h-3.5 w-3.5 text-cinova-gold" />
                  <span>Squad Comms</span>
                  {unreadChat > 0 && (
                    <span className="rounded-full bg-cinova-gold px-1.5 py-0.5 font-mono text-[10px] font-bold text-cinova-on-gold">
                      {unreadChat}
                    </span>
                  )}
                </button>
              </div>

              {activeMediaTab === 'queue' && room.visibility !== 'public' ? (
                <div className="grid min-w-0 gap-5 xl:grid-cols-2">
                  {/* Upload Video Card */}
                  <div className="min-w-0 space-y-2.5">
                    {videos.length >= (room?.max_videos_per_group || 5) && (
                      <div className="rounded-2xl border border-cinova-warning-border bg-cinova-warning-bg px-4 py-3 text-xs text-cinova-warning">
                        <strong className="text-cinova-text">Upload Limit Reached ({videos.length}/{room?.max_videos_per_group || 5}):</strong>{' '}
                        This group has reached the maximum of {room?.max_videos_per_group || 5} uploaded videos. Remove a video from the playlist to upload a replacement.
                      </div>
                    )}
                    <VideoUploadForm
                      onSubmit={handleUploadVideo}
                      title={uploadTitle}
                      onTitleChange={setUploadTitle}
                      file={uploadFile}
                      onFileSelect={(selectedFile) => {
                        setUploadError('');
                        setUploadSuccess('');
                        setUploadFile(selectedFile);
                      }}
                      uploading={uploading}
                      uploadProgress={uploadProgress}
                      error={uploadError}
                      success={uploadSuccess}
                      onDismissSuccess={() => setUploadSuccess('')}
                      heading={`Upload Video to Room (${videos.length}/${room?.max_videos_per_group || 5})`}
                      className={`min-w-0 rounded-2xl border border-cinova-border bg-cinova-card p-4 sm:p-5 lg:p-6 ${videos.length >= (room?.max_videos_per_group || 5) ? 'opacity-65' : ''}`}
                    />
                  </div>

                  {/* Room Videos Queue Card (Smart Continuous Playlist, Max 5 Videos) */}
                  <div className="flex min-w-0 flex-col rounded-2xl border border-cinova-border bg-cinova-card p-4 sm:p-5 lg:p-6">
                    <SharedPlaylistPanel
                      videos={videos}
                      maxVideos={room?.max_videos_per_group || 5}
                      currentVideoId={playbackState?.source_type !== 'external' ? playbackState?.video_id : null}
                      autoPlayNext={autoPlayNext}
                      playlistCompleted={playlistCompleted}
                      canManage={room.visibility !== 'public' || isCreator}
                      canDeleteVideo={(v) =>
                        isCreator || Number(v.uploaded_by) === Number(user?.id)
                      }
                      onSelectVideo={(vid) => {
                        setPlaylistCompleted(false);
                        handleSelectVideo(vid);
                      }}
                      onReorder={handleReorderVideos}
                      onToggleAutoPlay={handleToggleAutoPlayNext}
                      onDeleteVideo={handleDeleteRoomVideo}
                    />
                  </div>
                </div>
              ) : (
                <StreamingPlatformHub
                  mode="room"
                  isHost={isCreator}
                  youtubeOnly={room.visibility === 'public'}
                  activeStream={playbackState}
                  onSubmitLink={handleSharePlatformLink}
                  submitting={platformSubmitting}
                  serverError={platformError}
                  serverSuccess={platformSuccess}
                  uploadState={
                    room.visibility === 'public'
                      ? null
                      : {
                          onSubmit: handleUploadVideo,
                          title: uploadTitle,
                          onTitleChange: setUploadTitle,
                          file: uploadFile,
                          onFileSelect: (selectedFile) => {
                            setUploadError('');
                            setUploadSuccess('');
                            setUploadFile(selectedFile);
                          },
                          uploading,
                          uploadProgress,
                          error: uploadError,
                          success: uploadSuccess,
                          onDismissSuccess: () => setUploadSuccess(''),
                        }
                  }
                />
              )}
          </div>

          {/* Right Sidebar: Shared Chatboard & Members (Beside Theater on desktop, Right below Player on mobile) */}
          {(() => {
            const callBusy = [
              'calling',
              'ringing',
              'connecting',
              'connected',
              'reconnecting',
            ].includes(callState);

            return (
              <aside
                ref={commsSectionRef}
                className="order-2 flex h-[56dvh] max-h-[540px] min-h-[380px] min-w-0 flex-col overflow-hidden rounded-2xl border border-cinova-border bg-cinova-card sm:h-[540px] sm:max-h-[600px] lg:sticky lg:top-20 lg:col-span-4 lg:row-span-2 lg:h-[calc(100dvh-6rem)] lg:max-h-[760px] lg:min-h-[480px]"
              >
                {/* Call Controls Bar inside Squad Comms Header */}
                <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-cinova-border bg-cinova-secondary px-4 py-3">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className={`h-2 w-2 shrink-0 rounded-full ${
                        socketConnected ? 'bg-cinova-success' : 'bg-cinova-warning'
                      }`}
                    />
                    <div className="min-w-0">
                      <h2 className="font-display truncate text-xs font-bold tracking-wide text-cinova-text">
                        Squad Comms
                      </h2>
                      <p className="text-[10px] text-cinova-secondary-text">
                        {socketConnected
                          ? `${connectedMemberCount} online`
                          : 'Reconnecting socket...'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        startCall({ roomId, roomTitle: room.title, type: 'voice' })
                      }
                      disabled={callBusy}
                      title="Start Voice Call with room participants"
                      className="inline-flex items-center gap-1.5 rounded-xl border border-cinova-success-border bg-cinova-success-bg px-2.5 py-1.5 text-[11px] font-bold text-cinova-success transition-colors hover:bg-cinova-success-bg disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <AssetSvgIcon name="call" className="h-3.5 w-3.5" />
                      <span>Voice Call</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        startCall({ roomId, roomTitle: room.title, type: 'video' })
                      }
                      disabled={callBusy}
                      title="Start Video Call with room participants"
                      className="inline-flex items-center gap-1.5 rounded-xl border border-cinova-border bg-cinova-elevated px-2.5 py-1.5 text-[11px] font-bold text-cinova-text transition-colors hover:border-cinova-gold hover:bg-cinova-gold hover:text-cinova-on-gold disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <AssetSvgIcon name="vcall" className="h-3.5 w-3.5 text-cinova-gold" />
                      <span>Video Call</span>
                    </button>
                  </div>
                </div>

                {/* Ongoing Room Call Join Banner */}
                {roomActiveCall &&
                  callState === 'idle' &&
                  !roomActiveCall.participants?.some(
                    (p) => Number(p.id) === Number(user?.id)
                  ) && (
                    <div className="flex shrink-0 items-center justify-between gap-2 border-b border-cinova-success-border bg-cinova-success-bg px-4 py-2.5 text-xs">
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-cinova-success">
                          {roomActiveCall.callType === 'video' ? 'Video' : 'Voice'} call in progress
                        </p>
                        <p className="truncate text-[11px] text-cinova-success/80">
                          {roomActiveCall.participants?.length || 1} participant(s) active
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => joinActiveCall(roomId)}
                        className="shrink-0 rounded-xl bg-cinova-success px-3 py-1.5 text-[11px] font-bold text-white transition-colors hover:opacity-90"
                      >
                        Join Call
                      </button>
                    </div>
                  )}

                {/* Chatboard, Polls & Members Tabs */}
                <div className="grid shrink-0 grid-cols-3 gap-1 border-b border-cinova-border bg-cinova-secondary p-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('chat');
                      setUnreadChat(0);
                    }}
                    className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-[11px] font-bold transition-colors ${
                      activeTab === 'chat'
                        ? 'bg-cinova-gold text-cinova-on-gold'
                        : 'border border-transparent text-cinova-secondary-text hover:bg-cinova-elevated hover:text-cinova-text'
                    }`}
                  >
                    <AssetSvgIcon
                      name="chat"
                      className={`h-3.5 w-3.5 ${
                        activeTab === 'chat' ? 'text-cinova-on-gold' : 'text-cinova-gold-text'
                      }`}
                    />
                    <span>Chat</span>
                    {unreadChat > 0 && (
                      <span className="rounded-full border border-cinova-gold/40 bg-cinova-gold-muted px-1.5 py-0.5 font-mono text-[10px] font-bold text-cinova-text">
                        {unreadChat}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveTab('polls')}
                    className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-[11px] font-bold transition-colors ${
                      activeTab === 'polls'
                        ? 'bg-cinova-gold text-cinova-on-gold'
                        : 'border border-transparent text-cinova-secondary-text hover:bg-cinova-elevated hover:text-cinova-text'
                    }`}
                  >
                    <BarChart3
                      className={`h-3.5 w-3.5 ${
                        activeTab === 'polls' ? 'text-cinova-on-gold' : 'text-cinova-gold-text'
                      }`}
                    />
                    <span>Polls</span>
                    {polls.filter((p) => p.status === 'active').length > 0 && (
                      <span className="rounded-full bg-cinova-success px-1.5 py-0.5 font-mono text-[9px] font-bold text-white">
                        {polls.filter((p) => p.status === 'active').length}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveTab('members')}
                    className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-[11px] font-bold transition-colors ${
                      activeTab === 'members'
                        ? 'bg-cinova-gold text-cinova-on-gold'
                        : 'border border-transparent text-cinova-secondary-text hover:bg-cinova-elevated hover:text-cinova-text'
                    }`}
                  >
                    <AssetSvgIcon
                      name="twopeople"
                      className={`h-3.5 w-3.5 ${
                        activeTab === 'members' ? 'text-cinova-on-gold' : 'text-cinova-gold-text'
                      }`}
                    />
                    <span>People</span>
                    <span
                      className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                        activeTab === 'members'
                          ? 'bg-cinova-secondary/40 text-cinova-text'
                          : 'border border-cinova-border bg-cinova-elevated text-cinova-secondary-text'
                      }`}
                    >
                      {members.length}
                    </span>
                    {isCreator && rejoinRequests.length > 0 && (
                      <span className="rounded-full border border-cinova-warning-border bg-cinova-warning-bg px-1.5 py-0.5 font-mono text-[10px] font-bold text-cinova-warning">
                        {rejoinRequests.length}
                      </span>
                    )}
                  </button>
                </div>

                {activeTab === 'polls' ? (
                  <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-cinova-card p-4">
                    <LivePollsPanel
                      roomId={roomId}
                      videos={room.visibility === 'public' ? [] : videos}
                      externalVideos={externalVideos}
                      isPublicRoom={room.visibility === 'public'}
                      polls={polls}
                      onPollsChange={setPolls}
                      canCreate={room.visibility !== 'public' || isCreator}
                      isHost={isCreator}
                      winnerBanner={winnerBanner}
                      onDismissWinner={() => setWinnerBanner(null)}
                    />
                  </div>
                ) : activeTab === 'chat' ? (
                  <>
                    {/* Chat Messages (independent scrolling — never moves the video player!) */}
                    <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-cinova-card">
                      <div
                        ref={chatScrollContainerRef}
                        onScroll={handleChatScroll}
                        onClick={() => {
                          if (reactionPickerMsgId !== null) setReactionPickerMsgId(null);
                        }}
                        className="min-h-0 flex-1 space-y-3.5 overflow-y-auto overscroll-contain p-4"
                      >
                        {chatMessages.length === 0 ? (
                          <div className="flex h-full flex-col items-center justify-center px-4 py-10 text-center">
                            <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-cinova-border bg-cinova-elevated text-cinova-gold">
                              <AssetSvgIcon name="chat" className="h-5 w-5 text-cinova-gold" />
                            </div>
                            <p className="font-display mt-3 text-xs font-bold text-cinova-text">
                              No messages yet
                            </p>
                            <p className="mt-1 max-w-[220px] text-[11px] leading-relaxed text-cinova-secondary-text">
                              Say hello to the squad, reply to messages, or react with emojis.
                            </p>
                          </div>
                        ) : (
                          chatMessages.map((msg) => {
                            if (msg.message_type === 'system') {
                              return (
                                <div key={msg.id} className="flex justify-center">
                                  <span className="rounded-full border border-cinova-border bg-cinova-secondary px-3 py-1 text-center text-[11px] text-cinova-secondary-text">
                                    {msg.message}
                                  </span>
                                </div>
                              );
                            }

                            const isMe = Number(msg.sender_id) === Number(user?.id);
                            const senderAvatar = isMe ? user?.avatar : msg.sender_avatar;
                            const senderName = isMe ? 'You' : msg.sender_name || 'Member';
                            const isSenderHost = members.some(
                              (m) => m.role === 'host' && Number(m.user_id) === Number(msg.sender_id)
                            );
                            const isHighlighted = Number(highlightedMsgId) === Number(msg.id);
                            const reactions = Array.isArray(msg.reactions) ? msg.reactions : [];
                            const isPickerOpen = Number(reactionPickerMsgId) === Number(msg.id);

                            // Calculate WhatsApp-style delivery/read status for own messages (supports group chats)
                            let deliveryState = 'sent';
                            let receiptTitle = 'Sent';
                            if (isMe && msg.id) {
                              const otherMembers = members.filter(
                                (m) => Number(m.user_id) !== Number(user?.id)
                              );
                              const memberNameById = new Map(
                                otherMembers.map((m) => [Number(m.user_id), m.name || 'Member'])
                              );
                              const readIds = Object.entries(chatReadWatermarks)
                                .filter(
                                  ([uid, lastId]) =>
                                    Number(uid) !== Number(user?.id) &&
                                    Number(lastId) >= Number(msg.id)
                                )
                                .map(([uid]) => Number(uid));
                              const deliveredIds = new Set([
                                ...readIds,
                                ...Object.entries(chatDeliveryWatermarks)
                                  .filter(
                                    ([uid, lastId]) =>
                                      Number(uid) !== Number(user?.id) &&
                                      Number(lastId) >= Number(msg.id)
                                  )
                                  .map(([uid]) => Number(uid)),
                              ]);

                              const totalPeers = otherMembers.length;
                              if (readIds.length > 0) {
                                deliveryState = 'read';
                                const names = readIds
                                  .map((id) => memberNameById.get(id))
                                  .filter(Boolean);
                                receiptTitle =
                                  totalPeers > 1
                                    ? `Read by ${readIds.length}/${totalPeers}${names.length ? ` (${names.join(', ')})` : ''}`
                                    : 'Read';
                              } else if (deliveredIds.size > 0) {
                                deliveryState = 'delivered';
                                const names = [...deliveredIds]
                                  .map((id) => memberNameById.get(id))
                                  .filter(Boolean);
                                receiptTitle =
                                  totalPeers > 1
                                    ? `Delivered to ${deliveredIds.size}/${totalPeers}${names.length ? ` (${names.join(', ')})` : ''}`
                                    : 'Delivered';
                              }
                            }

                            return (
                              <div
                                key={msg.id}
                                id={`chat-msg-${msg.id}`}
                                className={`group relative flex items-end gap-2.5 rounded-xl px-1 py-0.5 transition-colors duration-300 ${
                                  isMe ? 'flex-row-reverse' : 'flex-row'
                                } ${isHighlighted ? 'bg-cinova-gold-muted ring-1 ring-[#C5A45D]/70' : ''}`}
                              >
                                <div className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full border border-cinova-border bg-cinova-elevated text-[10px] font-bold text-cinova-text">
                                  {senderAvatar ? (
                                    <img
                                      src={senderAvatar}
                                      alt={isMe ? user?.name || 'You' : msg.sender_name || 'Member'}
                                      className="h-full w-full object-cover"
                                    />
                                  ) : (
                                    getInitials(isMe ? user?.name : msg.sender_name || 'M')
                                  )}
                                </div>

                                <div
                                  className={`flex max-w-[82%] flex-col ${
                                    isMe ? 'items-end' : 'items-start'
                                  }`}
                                >
                                  <div className="mb-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                                    <span className="font-semibold text-cinova-text">
                                      {senderName}
                                    </span>
                                    {isSenderHost && (
                                      <span className="inline-flex items-center gap-0.5 rounded border border-cinova-gold bg-cinova-gold-muted px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-cinova-gold">
                                        Host
                                      </span>
                                    )}
                                    <span className="font-mono text-[10px] text-cinova-muted">
                                      {formatTimeOnly(msg.created_at)}
                                    </span>
                                  </div>

                                  <div
                                    className={`relative flex items-center gap-1.5 ${
                                      isMe ? 'flex-row-reverse' : 'flex-row'
                                    }`}
                                  >
                                    <div
                                      className={`max-w-full break-words rounded-2xl border px-3.5 py-2 text-xs leading-relaxed ${
                                        isMe
                                          ? 'rounded-tr-sm border-cinova-gold bg-cinova-gold text-cinova-on-gold'
                                          : 'rounded-tl-sm border-cinova-border bg-cinova-elevated text-cinova-text'
                                      }`}
                                    >
                                      {/* Quoted Reply Preview (click jumps & highlights original message) */}
                                      {msg.reply_to && (
                                        <button
                                          type="button"
                                          onClick={() => jumpToMessage(msg.reply_to.id)}
                                          className={`mb-2 block w-full rounded-lg border-l-2 px-2.5 py-1.5 text-left text-[11px] transition-colors ${
                                            isMe
                                              ? 'border-white/70 bg-black/15 hover:bg-black/25 dark:border-cinova-on-gold/60 dark:bg-black/20 dark:hover:bg-black/30'
                                              : 'border-cinova-gold bg-cinova-secondary hover:bg-cinova-elevated'
                                          }`}
                                          title="Jump to original message"
                                        >
                                          <p
                                            className={`font-semibold ${
                                              isMe ? 'text-cinova-on-gold' : 'text-cinova-gold-text'
                                            }`}
                                          >
                                            {Number(msg.reply_to.sender_id) === Number(user?.id)
                                              ? 'You'
                                              : msg.reply_to.sender_name || 'Member'}
                                          </p>
                                          <p
                                            className={`line-clamp-2 text-[10px] ${
                                              isMe ? 'text-cinova-on-gold/85' : 'text-cinova-secondary-text'
                                            }`}
                                          >
                                            {msg.reply_to.message}
                                          </p>
                                        </button>
                                      )}

                                      <p className="whitespace-pre-wrap break-words">{msg.message}</p>
                                    </div>

                                    {/* Quick Reply & React Actions */}
                                    <div
                                      className={`flex shrink-0 items-center gap-0.5 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 ${
                                        isPickerOpen ? 'sm:opacity-100' : ''
                                      }`}
                                    >
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setReactionPickerMsgId(isPickerOpen ? null : msg.id);
                                        }}
                                        aria-label="React to message"
                                        title="React"
                                        className="rounded-lg p-1 text-cinova-secondary-text transition-colors hover:bg-cinova-elevated hover:text-cinova-text"
                                      >
                                        <SmilePlus className="h-3.5 w-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setReplyingTo(msg);
                                          chatInputRef.current?.focus();
                                        }}
                                        aria-label="Reply to message"
                                        title="Reply"
                                        className="rounded-lg p-1 text-cinova-secondary-text transition-colors hover:bg-cinova-elevated hover:text-cinova-text"
                                      >
                                        <CornerUpLeft className="h-3.5 w-3.5" />
                                      </button>
                                    </div>

                                    {/* Floating Emoji Reaction Picker */}
                                    {isPickerOpen && (
                                      <div
                                        onClick={(e) => e.stopPropagation()}
                                        className={`animate-scale-pop absolute bottom-full z-20 mb-1.5 flex items-center gap-1 rounded-full border border-cinova-gold bg-cinova-card px-2 py-1 shadow-xl ${
                                          isMe ? 'right-0' : 'left-0'
                                        }`}
                                      >
                                        {REACTION_EMOJIS.map((emoji) => {
                                          const myReacted = reactions.some(
                                            (r) =>
                                              r.emoji === emoji &&
                                              r.users?.some((u) => Number(u.id) === Number(user?.id))
                                          );
                                          return (
                                            <button
                                              key={emoji}
                                              type="button"
                                              onClick={() => handleToggleReaction(msg.id, emoji)}
                                              className={`flex h-7 w-7 items-center justify-center rounded-full text-sm transition-transform hover:scale-125 ${
                                                myReacted ? 'bg-cinova-gold' : 'hover:bg-cinova-elevated'
                                              }`}
                                              title={`React with ${emoji}`}
                                            >
                                              {emoji}
                                            </button>
                                          );
                                        })}
                                      </div>
                                    )}
                                  </div>

                                  {/* WhatsApp-style Delivery / Read Receipt (high contrast in Light & Dark Mode) */}
                                  {isMe && (
                                    <div
                                      className="mt-0.5 flex items-center justify-end gap-1 px-1"
                                      title={receiptTitle}
                                      aria-label={receiptTitle}
                                    >
                                      {deliveryState === 'read' ? (
                                        <CheckCheck className="h-3.5 w-3.5 text-[#2563EB] dark:text-[#53bdeb]" />
                                      ) : deliveryState === 'delivered' ? (
                                        <CheckCheck className="h-3.5 w-3.5 text-cinova-muted" />
                                      ) : (
                                        <Check className="h-3.5 w-3.5 text-cinova-muted" />
                                      )}
                                    </div>
                                  )}

                                  {/* Displayed Reactions Below Message */}
                                  {reactions.length > 0 && (
                                    <div
                                      className={`mt-1 flex flex-wrap gap-1 ${
                                        isMe ? 'justify-end' : 'justify-start'
                                      }`}
                                    >
                                      {reactions.map((r) => {
                                        const iReacted = r.users?.some(
                                          (u) => Number(u.id) === Number(user?.id)
                                        );
                                        const tooltip = (r.users || [])
                                          .map((u) =>
                                            Number(u.id) === Number(user?.id) ? 'You' : u.name
                                          )
                                          .join(', ');
                                        return (
                                          <button
                                            key={r.emoji}
                                            type="button"
                                            title={tooltip}
                                            onClick={() => handleToggleReaction(msg.id, r.emoji)}
                                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                                              iReacted
                                                ? 'border-cinova-gold bg-cinova-gold-muted text-cinova-text'
                                                : 'border-cinova-border bg-cinova-elevated text-cinova-secondary-text hover:border-cinova-gold hover:text-cinova-text'
                                            }`}
                                          >
                                            <span>{r.emoji}</span>
                                            <span className="font-mono text-[10px]">{r.count}</span>
                                          </button>
                                        );
                                      })}
                                    </div>
                                  )}
                                </div>
                              </div>
                            );
                          })
                        )}
                        <div ref={chatEndRef} />
                      </div>

                      {/* Floating "New Messages" Indicator Pill */}
                      {newMessagesBelow > 0 && (
                        <button
                          type="button"
                          onClick={() => scrollChatToBottom(true)}
                          className="animate-scale-pop absolute bottom-3 left-1/2 z-10 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-cinova-gold bg-cinova-gold px-3.5 py-1.5 text-xs font-bold text-cinova-on-gold shadow-lg transition-colors hover:bg-cinova-gold"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                          <span>
                            {newMessagesBelow} New Message{newMessagesBelow > 1 ? 's' : ''}
                          </span>
                        </button>
                      )}
                    </div>

                    {/* Chat Error Banner with Retry */}
                    {chatError && (
                      <div
                        role="alert"
                        className="flex items-center justify-between gap-2 border-t border-cinova-danger-border bg-cinova-danger-bg px-3 py-2 text-[11px] text-cinova-danger"
                      >
                        <span className="flex min-w-0 items-center gap-1.5">
                          <AssetSvgIcon name="info" className="h-3.5 w-3.5 shrink-0 text-cinova-danger" />
                          <span className="truncate">{chatError}</span>
                        </span>
                        <div className="flex shrink-0 items-center gap-1.5">
                          {failedMessage && (
                            <button
                              type="button"
                              onClick={() =>
                                sendChatText(failedMessage.text, {
                                  clearInput: true,
                                  replyToId: failedMessage.replyToId,
                                })
                              }
                              className="rounded-md border border-cinova-danger-border bg-cinova-danger-bg px-2 py-0.5 font-semibold text-cinova-danger hover:opacity-90"
                            >
                              Retry
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setChatError('');
                              setFailedMessage(null);
                            }}
                            aria-label="Dismiss chat error"
                            className="rounded p-0.5 text-cinova-danger transition-colors hover-tint hover:text-cinova-text"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Reply Preview Bar above Input */}
                    {replyingTo && (
                      <div className="flex items-center justify-between gap-2 border-t border-cinova-gold/60 bg-cinova-gold-muted px-3 py-2">
                        <div className="min-w-0 border-l-2 border-cinova-gold pl-2.5">
                          <p className="text-[10px] font-bold text-cinova-gold">
                            Replying to{' '}
                            {Number(replyingTo.sender_id) === Number(user?.id)
                              ? 'yourself'
                              : replyingTo.sender_name || 'Member'}
                          </p>
                          <p className="truncate text-[11px] text-cinova-text/80">{replyingTo.message}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setReplyingTo(null)}
                          aria-label="Cancel reply"
                          className="rounded-md p-1 text-cinova-secondary-text hover:bg-cinova-elevated hover:text-cinova-text"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}

                    {/* Quick Emoji Reactions */}
                    <div className="flex shrink-0 items-center justify-between gap-2 border-t border-cinova-border bg-cinova-secondary px-3 pt-2.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {REACTION_EMOJIS.map((emoji) => (
                          <button
                            key={emoji}
                            type="button"
                            disabled={sendingChat || !socketConnected}
                            onClick={() => sendChatText(emoji)}
                            className="inline-flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg border border-cinova-border bg-cinova-elevated px-2 py-1 text-sm transition-colors hover:border-cinova-gold hover:bg-cinova-gold disabled:cursor-not-allowed disabled:opacity-45"
                            title={`Send ${emoji}`}
                            aria-label={`Send ${emoji}`}
                          >
                            {emoji}
                          </button>
                        ))}
                      </div>
                      {chatInput.length > 1700 && (
                        <span className="font-mono text-[10px] text-cinova-secondary-text">
                          {chatInput.length}/2000
                        </span>
                      )}
                    </div>

                    {/* Chat Input & Send */}
                    <form
                      onSubmit={handleSendChat}
                      className="flex shrink-0 items-center gap-2 bg-cinova-secondary p-3 pt-2"
                    >
                      <input
                        ref={chatInputRef}
                        type="text"
                        value={chatInput}
                        disabled={!socketConnected}
                        onChange={(e) => setChatInput(e.target.value)}
                        placeholder={
                          socketConnected
                            ? replyingTo
                              ? 'Type your reply...'
                              : 'Message the squad...'
                            : 'Reconnecting to chat...'
                        }
                        maxLength={2000}
                        aria-label="Chat message"
                        className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-cinova-border bg-cinova-card px-3.5 py-2.5 text-sm text-cinova-text placeholder:text-cinova-muted transition-colors focus:border-cinova-gold focus:outline-none disabled:cursor-not-allowed disabled:opacity-55 sm:text-xs"
                      />
                      <button
                        type="submit"
                        disabled={sendingChat || !chatInput.trim() || !socketConnected}
                        className="inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-xl bg-cinova-gold text-cinova-on-gold transition-colors hover:bg-cinova-gold disabled:cursor-not-allowed disabled:opacity-45"
                        title="Send message"
                        aria-label="Send message"
                      >
                        {sendingChat ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <AssetSvgIcon name="send" className="h-4 w-4 text-cinova-on-gold" />
                        )}
                      </button>
                    </form>
                  </>
                ) : (
                  <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain bg-cinova-card p-4">
                    {/* Live Presence Summary + Manual Status Toggle */}
                    <div className="space-y-2 rounded-xl border border-cinova-border-subtle bg-cinova-secondary p-3 text-[11px]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-cinova-text">
                          <PresenceDot status={socketConnected ? 'online' : 'offline'} size="h-2 w-2" />
                          {socketConnected
                            ? `${connectedMemberCount} online · ${members.length} total`
                            : 'Waiting for connection...'}
                        </span>
                        <span className="font-mono text-[10px] text-cinova-gold">
                          ∞ Unlimited
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 border-t border-cinova-border-subtle pt-2">
                        <span className="text-[10px] font-semibold text-cinova-muted">My Status:</span>
                        <PresenceToggleControl
                          currentStatus={myManualPresence}
                          onChange={(next) => setMyManualPresence(next)}
                        />
                      </div>
                    </div>

                    {/* Active Members */}
                    <div className="space-y-2.5">
                      {members.map((m) => {
                        const isHostMember = m.role === 'host';
                        const isMe = Number(m.user_id) === Number(user?.id);
                        const isMemberOnline = isMe ? socketConnected : Boolean(m.is_connected);
                        const rel = !isMe ? getRelationshipWith(m.user_id) : null;
                        const buddyBusy = buddyActionBusyId === m.user_id;

                        return (
                          <div
                            key={m.user_id}
                            className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-cinova-border bg-cinova-secondary p-3 transition-colors hover:border-cinova-gold"
                          >
                            <div className="flex min-w-0 items-center gap-3">
                              <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-cinova-border bg-cinova-elevated text-xs font-bold text-cinova-text">
                                {m.avatar ? (
                                  <img
                                    src={m.avatar}
                                    alt={m.name}
                                    className="h-full w-full rounded-full object-cover"
                                  />
                                ) : (
                                  getInitials(m.name)
                                )}
                                <span
                                  className="absolute -bottom-0.5 -right-0.5 flex items-center justify-center rounded-full bg-cinova-secondary p-0.5"
                                >
                                  <PresenceDot
                                    status={
                                      !isMemberOnline
                                        ? 'offline'
                                        : isMe
                                          ? myManualPresence === 'busy'
                                            ? 'busy'
                                            : playbackState?.is_playing
                                              ? 'watching'
                                              : 'online'
                                          : m.presence_status || 'online'
                                    }
                                    size="h-2.5 w-2.5"
                                  />
                                </span>
                              </div>
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="truncate text-xs font-bold text-cinova-text">
                                    {m.name} {isMe && '(You)'}
                                  </span>
                                  {isHostMember && (
                                    <span className="inline-flex items-center gap-0.5 rounded-md border border-cinova-gold bg-cinova-gold-muted px-1.5 py-0.5 text-[10px] font-semibold text-cinova-gold">
                                      <AssetSvgIcon name="host" className="h-2.5 w-2.5 text-cinova-gold" />
                                      Host
                                    </span>
                                  )}
                                  <PresenceStatusPill
                                    status={
                                      !isMemberOnline
                                        ? 'offline'
                                        : isMe
                                          ? myManualPresence === 'busy'
                                            ? 'busy'
                                            : playbackState?.is_playing
                                              ? 'watching'
                                              : 'online'
                                          : m.presence_status || 'online'
                                    }
                                    activity={
                                      !isMemberOnline
                                        ? 'Offline'
                                        : isMe
                                          ? myManualPresence === 'busy'
                                            ? 'Busy'
                                            : playbackState?.is_playing
                                              ? 'Watching'
                                              : 'Online'
                                          : m.activity || ''
                                    }
                                  />
                                  {rel?.status === 'accepted' && (
                                    <span
                                      title="Friends"
                                      className="inline-flex items-center gap-0.5 rounded-md border border-cinova-success-border bg-cinova-success-bg px-1.5 py-0.5 text-[10px] font-semibold text-cinova-success"
                                    >
                                      <UserCheck className="h-2.5 w-2.5" />
                                      Friends
                                    </span>
                                  )}
                                </div>
                                <p
                                  className={`mt-0.5 text-[11px] ${
                                    isMemberOnline ? 'text-cinova-success' : 'text-cinova-muted'
                                  }`}
                                >
                                  {isMemberOnline
                                    ? 'Online in room'
                                    : formatLastSeen(m.last_seen_at, false)}
                                </p>
                              </div>
                            </div>

                            <div className="flex shrink-0 items-center gap-1.5">
                              {!isMe && m.is_connected && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      startCall({
                                        roomId,
                                        roomTitle: room.title,
                                        type: 'voice',
                                        targetUserId: m.user_id,
                                      })
                                    }
                                    disabled={callBusy}
                                    title={`Voice call ${m.name}`}
                                    aria-label={`Voice call ${m.name}`}
                                    className="rounded-lg border border-cinova-success-border bg-cinova-success-bg p-1.5 text-cinova-success transition-colors hover:bg-cinova-success-bg disabled:cursor-not-allowed disabled:opacity-40"
                                  >
                                    <AssetSvgIcon name="call" className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      startCall({
                                        roomId,
                                        roomTitle: room.title,
                                        type: 'video',
                                        targetUserId: m.user_id,
                                      })
                                    }
                                    disabled={callBusy}
                                    title={`Video call ${m.name}`}
                                    aria-label={`Video call ${m.name}`}
                                    className="rounded-lg border border-cinova-border bg-cinova-elevated p-1.5 text-cinova-gold transition-colors hover:border-cinova-gold hover:bg-cinova-gold hover:text-cinova-on-gold disabled:cursor-not-allowed disabled:opacity-40"
                                  >
                                    <AssetSvgIcon name="vcall" className="h-3.5 w-3.5" />
                                  </button>
                                </>
                              )}
                              {!isMe && rel?.status === 'none' && (
                                <button
                                  type="button"
                                  onClick={() => handleMemberBuddyAction(m.user_id, rel)}
                                  disabled={buddyBusy}
                                  title="Send buddy request"
                                  className="inline-flex items-center gap-1 rounded-lg border border-cinova-border bg-cinova-elevated px-2 py-1.5 text-[11px] font-medium text-cinova-text transition-colors hover:border-cinova-gold hover:bg-cinova-gold hover:text-cinova-on-gold disabled:opacity-50"
                                >
                                  <AssetSvgIcon name="addfriend" className="h-3.5 w-3.5 text-cinova-gold" />
                                  <span className="hidden sm:inline">Add Buddy</span>
                                </button>
                              )}
                              {!isMe && rel?.status === 'pending_outgoing' && (
                                <button
                                  type="button"
                                  onClick={() => handleMemberBuddyAction(m.user_id, rel)}
                                  disabled={buddyBusy}
                                  title="Click to cancel sent request"
                                  className="rounded-lg border border-cinova-border bg-cinova-elevated px-2 py-1 text-[10px] text-cinova-secondary-text transition-colors hover:border-cinova-danger-border hover:text-cinova-danger disabled:opacity-50"
                                >
                                  Request Sent
                                </button>
                              )}
                              {!isMe && rel?.status === 'pending_incoming' && (
                                <button
                                  type="button"
                                  onClick={() => handleMemberBuddyAction(m.user_id, rel)}
                                  disabled={buddyBusy}
                                  className="rounded-lg bg-cinova-gold px-2.5 py-1 text-[11px] font-semibold text-cinova-on-gold transition-colors hover:bg-cinova-gold disabled:opacity-50"
                                >
                                  Accept Request
                                </button>
                              )}

                              {isCreator && !isHostMember && (
                                <button
                                  type="button"
                                  onClick={() => handleRemoveMember(m.user_id, m.name)}
                                  title="Remove member"
                                  className="inline-flex items-center gap-1 rounded-lg border border-cinova-danger-border bg-cinova-danger-bg px-2.5 py-1.5 text-[11px] font-semibold text-cinova-danger transition-colors hover:bg-cinova-danger-bg"
                                >
                                  <AssetSvgIcon name="removefriend" className="h-3.5 w-3.5" />
                                  Remove
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Invite Friends Info */}
                    <div className="rounded-xl border border-cinova-border bg-cinova-secondary p-4 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-bold text-cinova-text">
                          Invite Squad (Unlimited)
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setInviteBuddyFeedback({ type: '', text: '' });
                            setInviteModalOpen(true);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-cinova-border bg-cinova-elevated px-2.5 py-1.5 text-[11px] font-bold text-cinova-text transition-colors hover:border-cinova-gold hover:bg-cinova-gold hover:text-cinova-on-gold"
                        >
                          <AssetSvgIcon name="addfriend" className="h-3 w-3 text-cinova-gold" />
                          Invite Buddy
                        </button>
                      </div>
                      <p className="mt-2 text-cinova-secondary-text">
                        Summon accepted buddies with one click, or share room code{' '}
                        <span className="font-mono font-semibold text-cinova-text">
                          {room.room_code}
                        </span>
                        .
                      </p>
                      {['localhost', '127.0.0.1'].includes(window.location.hostname) && (
                        <p className="mt-2.5 rounded-xl border border-cinova-border bg-cinova-elevated p-2.5 text-[11px] text-cinova-secondary-text">
                          You are on <span className="font-mono text-cinova-text">localhost</span>,
                          which only opens on this computer. To invite someone on another device,
                          open the app via your Wi-Fi IP, a public tunnel, or your deployed URL
                          before copying the link.
                        </p>
                      )}
                    </div>

                    {/* Pending Rejoin Requests (Host Only) */}
                    {isCreator && rejoinRequests.length > 0 && (
                      <div className="border-t border-cinova-border-subtle pt-4">
                        <h4 className="mb-2.5 text-xs font-bold uppercase tracking-wider text-cinova-secondary-text">
                          Rejoin Requests ({rejoinRequests.length})
                        </h4>
                        <div className="space-y-2">
                          {rejoinRequests.map((req) => (
                            <div
                              key={req.id}
                              className="flex items-center justify-between gap-2 rounded-xl border border-cinova-border bg-cinova-secondary p-3"
                            >
                              <span className="truncate text-xs font-semibold text-cinova-text">
                                {req.name}
                              </span>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleReviewRejoin(req.id, 'approved')}
                                  className="rounded-lg bg-cinova-gold px-2.5 py-1 text-[11px] font-semibold text-cinova-on-gold transition-colors hover:bg-cinova-gold"
                                >
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleReviewRejoin(req.id, 'rejected')}
                                  className="rounded-lg border border-cinova-border bg-cinova-elevated px-2.5 py-1 text-[11px] font-medium text-cinova-secondary-text transition-colors hover:text-cinova-text"
                                >
                                  Reject
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </aside>
            );
          })()}
        </div>
      </div>
    </div>
  );
}
