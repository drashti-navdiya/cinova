import { useEffect, useState } from 'react';
import { Check, Copy, Link2, MessageCircle, Send, Share2, X } from 'lucide-react';
import { copyToClipboard } from '../utils/clipboard';

export default function ShareRoomModal({ open, room, onClose }) {
  const [copiedKey, setCopiedKey] = useState(''); // 'code' | 'link' | 'message'

  useEffect(() => {
    if (!open) {
      setCopiedKey('');
      return undefined;
    }
    const handleEsc = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    document.addEventListener('keydown', handleEsc);
    return () => document.removeEventListener('keydown', handleEsc);
  }, [open, onClose]);

  if (!open || !room) return null;

  const inviteUrl = `${window.location.origin}/join/${room.invite_token || room.room_code}`;
  const shareMessage = `Join my Cinova Watch Party!\nRoom: ${room.title}\nRoom Code: ${room.room_code}\nJoin Link: ${inviteUrl}`;
  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const markCopied = (key) => {
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((prev) => (prev === key ? '' : prev)), 2200);
  };

  const handleCopy = async (text, key) => {
    const ok = await copyToClipboard(text);
    if (ok) markCopied(key);
  };

  const handleNativeShare = async () => {
    if (!canNativeShare) {
      await handleCopy(shareMessage, 'message');
      return;
    }
    try {
      await navigator.share({
        title: `Cinova: ${room.title}`,
        text: `Join my Cinova Watch Party "${room.title}"! Room Code: ${room.room_code}`,
        url: inviteUrl,
      });
    } catch (err) {
      if (err?.name !== 'AbortError') {
        await handleCopy(shareMessage, 'message');
      }
    }
  };

  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(shareMessage)}`;
  const telegramUrl = `https://t.me/share/url?url=${encodeURIComponent(inviteUrl)}&text=${encodeURIComponent(`Join my Cinova Watch Party "${room.title}"! Room Code: ${room.room_code}`)}`;

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
      className="modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-room-modal-title"
        className="animate-scale-pop w-full max-w-md overflow-hidden rounded-2xl border border-cinova-border bg-cinova-card"
      >
        <div className="flex items-center justify-between gap-3 border-b border-cinova-border bg-cinova-secondary px-5 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-cinova-gold bg-cinova-gold-muted text-cinova-gold-text">
              <Share2 className="h-4 w-4" />
            </span>
            <div>
              <h2 id="share-room-modal-title" className="font-display text-base font-bold text-cinova-text">
                Share Watch Room
              </h2>
              <p className="max-w-[240px] truncate text-xs text-cinova-secondary-text">{room.title}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share dialog"
            className="rounded-lg p-1.5 text-cinova-secondary-text transition-colors hover:bg-cinova-elevated hover:text-cinova-text"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          {/* Room Code Display */}
          <div className="rounded-xl border border-cinova-border bg-cinova-secondary p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-cinova-secondary-text">
              Unique Room Code
            </p>
            <div className="mt-2 flex items-center justify-between gap-3">
              <span className="font-mono text-2xl font-bold tracking-widest text-cinova-gold-text">
                {room.room_code}
              </span>
              <button
                type="button"
                onClick={() => handleCopy(room.room_code, 'code')}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold transition-colors ${
                  copiedKey === 'code'
                    ? 'border-cinova-success-border bg-cinova-success-bg text-cinova-success'
                    : 'btn-primary'
                }`}
              >
                {copiedKey === 'code' ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    Copied!
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy Code
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Shareable Link */}
          <div>
            <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-cinova-secondary-text">
              Invitation Link
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={inviteUrl}
                onFocus={(e) => e.target.select()}
                className="input-field min-w-0 flex-1 rounded-xl px-3 py-2.5 font-mono text-xs"
              />
              <button
                type="button"
                onClick={() => handleCopy(inviteUrl, 'link')}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-xs font-bold transition-colors ${
                  copiedKey === 'link'
                    ? 'border-cinova-success-border bg-cinova-success-bg text-cinova-success'
                    : 'border-cinova-border bg-cinova-elevated text-cinova-text hover:border-cinova-gold hover:bg-cinova-gold-muted'
                }`}
              >
                {copiedKey === 'link' ? <Check className="h-3.5 w-3.5" /> : <Link2 className="h-3.5 w-3.5" />}
                {copiedKey === 'link' ? 'Copied' : 'Copy'}
              </button>
            </div>
          </div>

          {/* Quick Share Targets */}
          <div className="grid grid-cols-2 gap-2.5">
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-cinova-success-border bg-cinova-success-bg px-3.5 py-2.5 text-xs font-bold text-cinova-success transition-colors hover:bg-cinova-success-bg"
            >
              <MessageCircle className="h-4 w-4" />
              WhatsApp
            </a>
            <a
              href={telegramUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-secondary inline-flex items-center justify-center gap-2 rounded-lg px-3.5 py-2.5 text-xs font-medium"
            >
              <Send className="h-4 w-4" />
              Telegram
            </a>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            {canNativeShare && (
              <button
                type="button"
                onClick={handleNativeShare}
                className="btn-primary inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold"
              >
                <Share2 className="h-3.5 w-3.5" />
                Share via App
              </button>
            )}
            <button
              type="button"
              onClick={() => handleCopy(shareMessage, 'message')}
              className={`inline-flex flex-1 items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-semibold transition-colors ${
                copiedKey === 'message'
                  ? 'border-cinova-success-border bg-cinova-success-bg text-cinova-success'
                  : 'border-cinova-border bg-cinova-elevated text-cinova-text hover:border-cinova-gold'
              }`}
            >
              {copiedKey === 'message' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedKey === 'message' ? 'Invite Copied!' : 'Copy Full Invite'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
