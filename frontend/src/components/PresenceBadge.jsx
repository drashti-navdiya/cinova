import { useState } from 'react';
import api from '../services/api';
import { getSocket } from '../services/socket';

export const PRESENCE_META = {
  online: {
    label: 'Online',
    dotClass: 'bg-cinova-success',
    ringClass: 'ring-emerald-400/35',
    badgeClass: 'border-cinova-success-border bg-cinova-success-bg text-cinova-success',
    pulse: true,
  },
  watching: {
    label: 'Watching',
    dotClass: 'bg-cinova-gold',
    ringClass: 'ring-purple-400/40',
    badgeClass: 'badge-gold',
    pulse: true,
  },
  busy: {
    label: 'Busy',
    dotClass: 'bg-cinova-danger',
    ringClass: 'ring-red-500/35',
    badgeClass: 'border-cinova-danger-border bg-cinova-danger-bg text-cinova-danger',
    pulse: false,
  },
  offline: {
    label: 'Offline',
    dotClass: 'bg-cinova-muted',
    ringClass: 'ring-slate-500/20',
    badgeClass: 'border-cinova-border bg-cinova-card text-cinova-muted',
    pulse: false,
  },
};

export function PresenceDot({ status = 'offline', size = 'h-2.5 w-2.5', className = '' }) {
  const meta = PRESENCE_META[status] || PRESENCE_META.offline;
  return (
    <span className={`relative inline-flex shrink-0 ${size} ${className}`} title={meta.label}>
      {meta.pulse && (
        <span
          className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-55 ${meta.dotClass}`}
        />
      )}
      <span className={`relative inline-flex h-full w-full rounded-full ${meta.dotClass}`} />
    </span>
  );
}

export function PresenceStatusPill({ status = 'offline', activity = '' }) {
  const meta = PRESENCE_META[status] || PRESENCE_META.offline;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${meta.badgeClass}`}
    >
      <PresenceDot status={status} size="h-1.5 w-1.5" />
      <span className="truncate max-w-[130px]">{activity || meta.label}</span>
    </span>
  );
}

export function PresenceToggleControl({ currentStatus = 'online', onChange }) {
  const [saving, setSaving] = useState(false);

  const toggle = async (next) => {
    if (saving || next === currentStatus) return;
    setSaving(true);
    try {
      await api.patch('/auth/presence', { status: next });
      getSocket()?.emit('presence:set_status', { status: next });
      onChange?.(next);
    } catch {
      // ignore transient error
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="inline-flex items-center gap-1 rounded-xl border border-cinova-border bg-cinova-secondary p-0.5">
      {['online', 'busy'].map((st) => {
        const active = currentStatus === st;
        const meta = PRESENCE_META[st];
        return (
          <button
            key={st}
            type="button"
            disabled={saving}
            onClick={() => toggle(st)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors ${
              active
                ? st === 'online'
                  ? 'bg-cinova-success-bg text-cinova-success border border-cinova-success-border'
                  : 'bg-cinova-danger-bg text-cinova-danger border border-cinova-danger-border'
                : 'text-cinova-muted border border-transparent hover:text-cinova-text'
            }`}
          >
            <PresenceDot status={st} size="h-2 w-2" />
            {meta.label}
          </button>
        );
      })}
    </div>
  );
}
