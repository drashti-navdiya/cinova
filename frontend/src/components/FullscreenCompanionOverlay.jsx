import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeftRight,
  Check,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Loader2,
  MessageSquare,
  Mic,
  MicOff,
  PhoneOff,
  RefreshCw,
  Send,
  Video,
  VideoOff,
  Volume2,
  X,
} from 'lucide-react';
import { ACTIVE_CALL_STATES, useCall } from '../context/CallContext';
import { useAuth } from '../context/AuthContext';
import { formatDuration, formatTimeOnly, getInitials } from '../utils/format';

function CompanionStreamVideo({ stream, muted = true, mirrored = false, className = '' }) {
  const ref = useRef(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (el.srcObject !== stream) {
      el.srcObject = stream || null;
    }
    if (stream) {
      el.play().catch(() => {});
    }
  }, [stream]);

  return (
    <video
      ref={ref}
      autoPlay
      playsInline
      muted={muted}
      className={`${className} ${mirrored ? '-scale-x-100' : ''}`}
    />
  );
}

function AvatarCircle({ src, name, sizeClass = 'h-9 w-9 text-xs' }) {
  return (
    <div
      className={`flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-cinova-border bg-cinova-elevated font-bold text-[#F5F3EE] ${sizeClass}`}
    >
      {src ? (
        <img src={src} alt={name} loading="lazy" decoding="async" className="h-full w-full object-cover" />
      ) : (
        getInitials(name)
      )}
    </div>
  );
}

/**
 * Rendered inside playerContainerRef during Fullscreen playback (uploaded video or YouTube)
 * so both the browser Fullscreen API top layer and CSS fallback show:
 * 1) Slideable / hideable floating Video/Voice Call corner window
 * 2) Slideable / hideable Squad Chat dashboard drawer
 */
export default function FullscreenCompanionOverlay({
  isFullscreen,
  chatOpen,
  onSetChatOpen,
  chatMessages,
  chatInput,
  onChatInputChange,
  onSendChat,
  onSendReaction,
  sendingChat,
  chatError,
  onDismissChatError,
  socketConnected,
  unreadChat,
  onClearUnread,
  members,
  chatReadWatermarks = {},
  chatDeliveryWatermarks = {},
}) {
  const { user } = useAuth();
  const {
    callState,
    callType,
    participants,
    remoteStreams,
    localStream,
    isMuted,
    isVideoOff,
    facingMode,
    callDuration,
    callError,
    statusNote,
    socketConnected: callSocketConnected,
    toggleMute,
    toggleVideo,
    endCall,
  } = useCall();

  const [callHidden, setCallHidden] = useState(false);
  const [callCorner, setCallCorner] = useState('left'); // 'left' | 'right'
  const [newMsgBelow, setNewMsgBelow] = useState(0);
  const chatScrollRef = useRef(null);
  const isNearBottomRef = useRef(true);
  const prevMsgCountRef = useRef(chatMessages.length);
  const callTouchStartXRef = useRef(null);
  const chatTouchStartXRef = useRef(null);
  const onClearUnreadRef = useRef(onClearUnread);
  onClearUnreadRef.current = onClearUnread;

  const isCallActive = ACTIVE_CALL_STATES.includes(callState);

  const handleChatScroll = () => {
    const el = chatScrollRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distance < 80;
    isNearBottomRef.current = nearBottom;
    if (nearBottom && newMsgBelow > 0) {
      setNewMsgBelow(0);
    }
  };

  const scrollChatToBottom = (smooth = true) => {
    const el = chatScrollRef.current;
    if (!el) return;
    if (smooth && typeof el.scrollTo === 'function') {
      el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    } else {
      el.scrollTop = el.scrollHeight;
    }
    isNearBottomRef.current = true;
    setNewMsgBelow(0);
  };

  // Reset call drawer hidden state whenever entering fullscreen with a fresh call
  useEffect(() => {
    if (!isFullscreen) {
      setCallHidden(false);
    }
  }, [isFullscreen]);

  // Move call window back to left corner if chat opens on the right edge to avoid overlap
  useEffect(() => {
    if (chatOpen && callCorner === 'right') {
      setCallCorner('left');
    }
  }, [chatOpen, callCorner]);

  // Smart independent scroll: ONLY auto-scroll if near bottom, otherwise show "New Messages" indicator
  useEffect(() => {
    if (!isFullscreen || !chatOpen) {
      prevMsgCountRef.current = chatMessages.length;
      return;
    }
    onClearUnreadRef.current?.();
    const added = chatMessages.length - prevMsgCountRef.current;
    prevMsgCountRef.current = chatMessages.length;

    if (added <= 0) return;
    if (isNearBottomRef.current) {
      scrollChatToBottom(true);
    } else {
      setNewMsgBelow((n) => n + added);
    }
  }, [isFullscreen, chatOpen, chatMessages.length]);

  if (!isFullscreen) return null;

  const effectiveCallStatus =
    !callSocketConnected && isCallActive ? 'reconnecting' : callState;

  const callStatusText =
    effectiveCallStatus === 'calling'
      ? 'Calling...'
      : effectiveCallStatus === 'ringing'
      ? 'Ringing...'
      : effectiveCallStatus === 'connecting'
      ? 'Connecting...'
      : effectiveCallStatus === 'reconnecting'
      ? 'Reconnecting...'
      : effectiveCallStatus === 'connected'
      ? formatDuration(callDuration)
      : '';

  const remoteParticipants = participants.filter((p) => Number(p.id) !== Number(user?.id));
  const primaryRemotePeer =
    remoteParticipants.find((peer) => {
      const st = remoteStreams[peer.id];
      return st && st.getVideoTracks().some((t) => t.readyState === 'live') && !peer.videoOff;
    }) ||
    remoteParticipants[0] ||
    null;

  const primaryRemoteStream = primaryRemotePeer ? remoteStreams[primaryRemotePeer.id] : null;
  const primaryRemoteHasVideo =
    Boolean(primaryRemoteStream) &&
    primaryRemoteStream.getVideoTracks().some((t) => t.readyState === 'live') &&
    !primaryRemotePeer?.videoOff;

  const stopBubble = (e) => e.stopPropagation();

  const handleCallTouchStart = (e) => {
    stopBubble(e);
    callTouchStartXRef.current = e.touches?.[0]?.clientX ?? null;
  };

  const handleCallTouchEnd = (e) => {
    stopBubble(e);
    const startX = callTouchStartXRef.current;
    const endX = e.changedTouches?.[0]?.clientX;
    callTouchStartXRef.current = null;
    if (startX === null || endX === undefined) return;
    const deltaX = endX - startX;
    if (callCorner === 'left' && deltaX < -45) {
      setCallHidden(true);
    } else if (callCorner === 'right' && deltaX > 45) {
      setCallHidden(true);
    }
  };

  const handleChatTouchStart = (e) => {
    stopBubble(e);
    chatTouchStartXRef.current = e.touches?.[0]?.clientX ?? null;
  };

  const handleChatTouchEnd = (e) => {
    stopBubble(e);
    const startX = chatTouchStartXRef.current;
    const endX = e.changedTouches?.[0]?.clientX;
    chatTouchStartXRef.current = null;
    if (startX === null || endX === undefined) return;
    const deltaX = endX - startX;
    if (chatOpen && deltaX > 50) {
      onSetChatOpen(false);
    } else if (!chatOpen && deltaX < -45) {
      onSetChatOpen(true);
    }
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-30">
      {/* 1. Floating Video / Voice Call Corner Window (Slide-to-Hide) */}
      {isCallActive && (
        <>
          <div
            onClick={stopBubble}
            onMouseDown={stopBubble}
            onTouchStart={handleCallTouchStart}
            onTouchEnd={handleCallTouchEnd}
            className={`pointer-events-auto absolute top-12 max-w-[calc(100vw-1.5rem)] w-[224px] rounded-2xl border border-cinova-gold bg-cinova-card/95 p-2.5 transition-transform duration-300 sm:top-16 sm:w-[272px] sm:p-3 ${
              callCorner === 'left' ? 'left-3 sm:left-4' : 'right-3 sm:right-4'
            } ${
              callHidden
                ? callCorner === 'left'
                  ? '-translate-x-[calc(100%+1.5rem)] pointer-events-none'
                  : 'translate-x-[calc(100%+1.5rem)] pointer-events-none'
                : 'translate-x-0'
            }`}
          >
            {/* Header Bar */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className={`h-2 w-2 shrink-0 rounded-full ${
                    effectiveCallStatus === 'connected'
                      ? 'bg-emerald-400'
                      : effectiveCallStatus === 'reconnecting'
                      ? 'animate-ping bg-amber-400'
                      : 'animate-pulse bg-cinova-gold'
                  }`}
                />
                <div className="min-w-0">
                  <p className="truncate text-[11px] font-bold text-[#F5F3EE]">
                    {remoteParticipants.length > 0
                      ? remoteParticipants.map((p) => p.name).join(', ')
                      : 'Active Call'}
                  </p>
                  <p className="flex items-center gap-1 font-mono text-[10px] text-cinova-gold">
                    {effectiveCallStatus === 'reconnecting' && (
                      <RefreshCw className="h-2.5 w-2.5 animate-spin text-cinova-warning" />
                    )}
                    <span>{callStatusText}</span>
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1">
                {!chatOpen && (
                  <button
                    type="button"
                    onClick={() => setCallCorner((c) => (c === 'left' ? 'right' : 'left'))}
                    title={`Move call window to ${callCorner === 'left' ? 'top-right' : 'top-left'} corner`}
                    aria-label="Switch call corner"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-cinova-border bg-cinova-elevated text-cinova-secondary-text transition-colors hover:border-cinova-gold hover:text-[#F5F3EE]"
                  >
                    <ArrowLeftRight className="h-3 w-3" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setCallHidden(true)}
                  title="Slide to hide call window"
                  aria-label="Slide to hide call window"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-cinova-border bg-cinova-elevated text-cinova-secondary-text transition-colors hover:border-cinova-gold hover:text-[#F5F3EE]"
                >
                  {callCorner === 'left' ? (
                    <ChevronLeft className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            </div>

            {/* Compact Live Video or Voice Stage */}
            <div className="relative mt-2.5 aspect-video w-full overflow-hidden rounded-xl border border-cinova-border bg-cinova-secondary">
              {callType === 'video' ? (
                primaryRemoteHasVideo ? (
                  <CompanionStreamVideo
                    stream={primaryRemoteStream}
                    muted
                    className="h-full w-full object-cover"
                  />
                ) : localStream && !isVideoOff ? (
                  <CompanionStreamVideo
                    stream={localStream}
                    muted
                    mirrored={facingMode === 'user'}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center p-2 text-center">
                    <AvatarCircle
                      src={primaryRemotePeer?.avatar || user?.avatar}
                      name={primaryRemotePeer?.name || user?.name}
                      sizeClass="h-11 w-11 text-xs"
                    />
                    <span className="mt-1 text-[10px] text-cinova-secondary-text">
                      {primaryRemotePeer
                        ? primaryRemotePeer.videoOff
                          ? 'Camera off'
                          : 'Connecting video...'
                        : 'Waiting for squad...'}
                    </span>
                  </div>
                )
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center p-2 text-center">
                  <div className="flex items-center -space-x-2">
                    {(remoteParticipants.length > 0 ? remoteParticipants : [user])
                      .slice(0, 3)
                      .map((p) => (
                        <AvatarCircle
                          key={p?.id || 'me'}
                          src={p?.avatar}
                          name={p?.name}
                          sizeClass="h-10 w-10 text-xs ring-2 ring-cinova-secondary"
                        />
                      ))}
                  </div>
                  <span className="mt-1.5 inline-flex items-center gap-1 text-[10px] font-semibold text-cinova-success">
                    <Volume2 className="h-3 w-3" />
                    Voice Call Live
                  </span>
                </div>
              )}

              {/* Self Preview Corner when remote video is visible */}
              {callType === 'video' && primaryRemoteHasVideo && (
                <div className="absolute bottom-1.5 right-1.5 h-10 w-14 overflow-hidden rounded-lg border border-cinova-gold bg-cinova-secondary">
                  {localStream && !isVideoOff ? (
                    <CompanionStreamVideo
                      stream={localStream}
                      muted
                      mirrored={facingMode === 'user'}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-[8px] text-cinova-secondary-text">
                      Off
                    </div>
                  )}
                </div>
              )}
            </div>

            {(callError || (statusNote && effectiveCallStatus !== 'connected')) && (
              <p className="mt-2 truncate rounded-lg border border-cinova-border bg-cinova-secondary px-2 py-1 text-[10px] text-cinova-secondary-text">
                {callError || statusNote}
              </p>
            )}

            {/* Quick Call Controls */}
            <div className="mt-2.5 flex items-center gap-1.5">
              <button
                type="button"
                onClick={toggleMute}
                className={`inline-flex min-h-[32px] flex-1 items-center justify-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-bold transition-colors ${
                  isMuted
                    ? 'border-cinova-danger-border bg-cinova-danger-bg text-cinova-danger'
                    : 'border-cinova-border bg-cinova-elevated text-[#F5F3EE] hover:border-cinova-gold hover:bg-cinova-gold-muted'
                }`}
                title={isMuted ? 'Unmute' : 'Mute'}
              >
                {isMuted ? <MicOff className="h-3 w-3" /> : <Mic className="h-3 w-3" />}
                <span>{isMuted ? 'Unmute' : 'Mute'}</span>
              </button>

              {callType === 'video' && (
                <button
                  type="button"
                  onClick={toggleVideo}
                  className={`inline-flex min-h-[32px] flex-1 items-center justify-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-bold transition-colors ${
                    isVideoOff
                      ? 'border-cinova-danger-border bg-cinova-danger-bg text-cinova-danger'
                      : 'border-cinova-border bg-cinova-elevated text-[#F5F3EE] hover:border-cinova-gold hover:bg-cinova-gold-muted'
                  }`}
                  title={isVideoOff ? 'Camera On' : 'Camera Off'}
                >
                  {isVideoOff ? <VideoOff className="h-3 w-3" /> : <Video className="h-3 w-3" />}
                  <span>{isVideoOff ? 'Cam' : 'Cam'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={endCall}
                aria-label="End Call"
                title="End Call"
                className="inline-flex min-h-[32px] items-center justify-center gap-1 rounded-lg border border-cinova-danger-border bg-red-700 px-2.5 py-1 text-[11px] font-bold text-[#F5F3EE] transition-colors hover:bg-red-600"
              >
                <PhoneOff className="h-3 w-3" />
              </button>
            </div>
          </div>

          {/* Edge Pill to Slide Call Back In when Hidden */}
          {callHidden && (
            <button
              type="button"
              onClick={(e) => {
                stopBubble(e);
                setCallHidden(false);
              }}
              className={`pointer-events-auto absolute top-20 inline-flex items-center gap-1.5 border border-cinova-gold bg-cinova-card/95 px-2.5 py-2 text-[11px] font-bold text-[#F5F3EE] transition-colors hover:bg-cinova-gold hover:text-cinova-on-gold ${
                callCorner === 'left'
                  ? 'left-0 rounded-r-xl border-l-0'
                  : 'right-0 rounded-l-xl border-r-0'
              }`}
              title="Show Call Window"
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  effectiveCallStatus === 'connected' ? 'bg-emerald-400' : 'bg-cinova-gold'
                }`}
              />
              <Video className="h-3.5 w-3.5 text-cinova-gold" />
              <span className="font-mono">{callStatusText}</span>
              {callCorner === 'left' ? (
                <ChevronRight className="h-3.5 w-3.5" />
              ) : (
                <ChevronLeft className="h-3.5 w-3.5" />
              )}
            </button>
          )}
        </>
      )}

      {/* 2. Slideable / Hideable Fullscreen Chat Dashboard Drawer (Right Edge) */}
      <div
        onClick={stopBubble}
        onMouseDown={stopBubble}
        onKeyDown={stopBubble}
        onTouchStart={handleChatTouchStart}
        onTouchEnd={handleChatTouchEnd}
        className={`pointer-events-auto absolute bottom-20 right-0 top-14 flex w-[290px] max-w-[88vw] flex-col overflow-hidden rounded-l-2xl border-y border-l border-cinova-border bg-cinova-card/95 transition-transform duration-300 sm:w-[340px] ${
          chatOpen ? 'translate-x-0' : 'translate-x-full pointer-events-none'
        }`}
      >
        {/* Chat Drawer Header */}
        <div className="flex items-center justify-between gap-2 border-b border-cinova-border bg-cinova-secondary px-3.5 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <span
              className={`h-2 w-2 shrink-0 rounded-full ${
                socketConnected ? 'bg-emerald-400' : 'bg-amber-400'
              }`}
            />
            <MessageSquare className="h-3.5 w-3.5 shrink-0 text-cinova-gold" />
            <span className="font-display truncate text-xs font-bold text-[#F5F3EE]">
              Squad Chat
            </span>
          </div>

          <button
            type="button"
            onClick={() => onSetChatOpen(false)}
            title="Slide to hide chat"
            aria-label="Hide chat dashboard"
            className="inline-flex h-7 items-center gap-1 rounded-lg border border-cinova-border bg-cinova-elevated px-2 text-[11px] font-semibold text-cinova-secondary-text transition-colors hover:border-cinova-gold hover:text-[#F5F3EE]"
          >
            <span>Hide</span>
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Messages Feed (independent scrolling) */}
        <div
          ref={chatScrollRef}
          onScroll={handleChatScroll}
          className="relative flex-1 space-y-3 overflow-y-auto overscroll-contain p-3.5"
        >
          {chatMessages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <MessageSquare className="h-6 w-6 text-cinova-gold" />
              <p className="mt-2 text-xs font-semibold text-[#F5F3EE]">No messages yet</p>
              <p className="mt-0.5 text-[11px] text-cinova-secondary-text">
                Chat or react while watching in fullscreen.
              </p>
            </div>
          ) : (
            chatMessages.map((msg) => {
              if (msg.message_type === 'system') {
                return (
                  <div key={msg.id} className="flex justify-center">
                    <span className="rounded-full border border-cinova-border bg-cinova-secondary px-2.5 py-0.5 text-center text-[10px] text-cinova-secondary-text">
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
              let deliveryState = 'sent';
              if (isMe && msg.id) {
                const readByAny = Object.entries(chatReadWatermarks).some(
                  ([uid, lastId]) =>
                    Number(uid) !== Number(user?.id) && Number(lastId) >= Number(msg.id)
                );
                const deliveredToAny = Object.entries(chatDeliveryWatermarks).some(
                  ([uid, lastId]) =>
                    Number(uid) !== Number(user?.id) && Number(lastId) >= Number(msg.id)
                );
                if (readByAny) deliveryState = 'read';
                else if (deliveredToAny) deliveryState = 'delivered';
              }

              return (
                <div
                  key={msg.id}
                  className={`flex items-end gap-2 ${isMe ? 'flex-row-reverse' : 'flex-row'}`}
                >
                  <AvatarCircle
                    src={senderAvatar}
                    name={isMe ? user?.name || 'You' : msg.sender_name || 'M'}
                    sizeClass="h-6 w-6 text-[9px]"
                  />
                  <div className={`flex max-w-[82%] flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                    <div className="mb-0.5 flex flex-wrap items-center gap-1 text-[10px]">
                      <span className="font-semibold text-[#F5F3EE]">{senderName}</span>
                      {isSenderHost && (
                        <span className="rounded border border-cinova-gold bg-cinova-gold-muted px-1 py-0.5 text-[8px] font-bold uppercase text-cinova-gold">
                          Host
                        </span>
                      )}
                      <span className="font-mono text-[9px] text-cinova-muted">
                        {formatTimeOnly(msg.created_at)}
                      </span>
                    </div>
                    <div
                      className={`w-full break-words rounded-2xl border px-3 py-2 text-xs leading-relaxed ${
                        isMe
                          ? 'rounded-tr-sm border-cinova-gold/60 bg-cinova-gold text-cinova-on-gold'
                          : 'rounded-tl-sm border-cinova-border bg-cinova-elevated text-[#F5F3EE]'
                      }`}
                    >
                      {msg.message}
                    </div>
                    {isMe && (
                      <div className="mt-0.5 flex items-center justify-end px-0.5" title={deliveryState}>
                        {deliveryState === 'read' ? (
                          <CheckCheck className="h-3 w-3 text-[#53bdeb]" />
                        ) : deliveryState === 'delivered' ? (
                          <CheckCheck className="h-3 w-3 text-cinova-muted" />
                        ) : (
                          <Check className="h-3 w-3 text-cinova-muted" />
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* New Messages Indicator inside Fullscreen Drawer */}
        {newMsgBelow > 0 && (
          <div className="flex justify-center border-t border-cinova-border bg-cinova-card px-3 py-1.5">
            <button
              type="button"
              onClick={() => scrollChatToBottom(true)}
              className="btn-primary inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-bold"
            >
              <span>↓ {newMsgBelow} New Message{newMsgBelow > 1 ? 's' : ''}</span>
            </button>
          </div>
        )}

        {/* Chat Error */}
        {chatError && (
          <div className="flex items-center justify-between gap-2 border-t border-cinova-danger-border bg-cinova-danger-bg px-3 py-1.5 text-[11px] text-cinova-danger">
            <span className="flex items-center gap-1.5 truncate">
              <AlertCircle className="h-3.5 w-3.5 shrink-0 text-cinova-danger" />
              <span className="truncate">{chatError}</span>
            </span>
            <button
              type="button"
              onClick={onDismissChatError}
              className="rounded p-0.5 text-cinova-danger hover-tint"
              aria-label="Dismiss error"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        )}

        {/* Quick Reactions */}
        <div className="flex flex-wrap items-center gap-1 border-t border-cinova-border bg-cinova-secondary px-3 pt-2">
          {['🔥', '😂', '😱', '❤️', '👏', '🍿'].map((emoji) => (
            <button
              key={emoji}
              type="button"
              disabled={sendingChat || !socketConnected}
              onClick={() => onSendReaction(emoji)}
              className="inline-flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg border border-cinova-border bg-cinova-elevated px-1.5 py-1 text-sm transition-colors hover:border-cinova-gold hover:bg-cinova-gold disabled:opacity-45"
              title={`Send ${emoji}`}
            >
              {emoji}
            </button>
          ))}
        </div>

        {/* Input + Send */}
        <form onSubmit={onSendChat} className="flex items-center gap-2 bg-cinova-secondary p-3 pt-2">
          <input
            type="text"
            value={chatInput}
            disabled={!socketConnected}
            onChange={(e) => onChatInputChange(e.target.value)}
            placeholder={socketConnected ? 'Message the squad...' : 'Reconnecting chat...'}
            maxLength={2000}
            aria-label="Fullscreen chat message"
            className="input-field min-h-[38px] min-w-0 flex-1 rounded-xl px-3 py-2 text-xs disabled:opacity-55"
          />
          <button
            type="submit"
            disabled={sendingChat || !chatInput.trim() || !socketConnected}
            aria-label="Send message"
            className="btn-primary inline-flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-xl disabled:opacity-45"
          >
            {sendingChat ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
          </button>
        </form>
      </div>

      {/* Edge Pill on Right Edge to Slide Open Chat Dashboard when Hidden */}
      {!chatOpen && (
        <button
          type="button"
          onClick={(e) => {
            stopBubble(e);
            onSetChatOpen(true);
          }}
          onTouchStart={handleChatTouchStart}
          onTouchEnd={handleChatTouchEnd}
          className="pointer-events-auto absolute right-0 top-1/2 -translate-y-1/2 inline-flex flex-col items-center gap-1 rounded-l-xl border border-r-0 border-cinova-gold bg-cinova-card/95 px-2.5 py-3 text-[11px] font-bold text-[#F5F3EE] transition-colors hover:bg-cinova-gold hover:text-cinova-on-gold"
          title="Open Chat Dashboard"
          aria-label="Open Chat Dashboard"
        >
          <ChevronLeft className="h-3.5 w-3.5 text-cinova-gold" />
          <MessageSquare className="h-4 w-4 text-cinova-gold" />
          <span className="text-[10px]">Chat</span>
          {unreadChat > 0 && (
            <span className="rounded-full bg-cinova-gold px-1.5 py-0.5 font-mono text-[9px] font-bold text-cinova-on-gold">
              {unreadChat}
            </span>
          )}
        </button>
      )}
    </div>
  );
}
