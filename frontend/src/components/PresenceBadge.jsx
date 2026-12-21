import { useState } from 'react';
import api from '../services/api';
import { getSocket } from '../services/socket';

export const PRESENCE_META = {
  online: {
    label: 'Online',
    dotClass: 'bg-emerald-400',
    ringClass: 'ring-emerald-400/35',
    badgeClass: 'border-emerald-500/40 bg-[#071f17] text-emerald-300',
    pulse: true,
  },
  watching: {
    label: 'Watching',
    dotClass: 'bg-purple-400',
    ringClass: 'ring-purple-400/40',
    badgeClass: 'border-purple-500/45 bg-[#1a0b2e] text-purple-200',
    pulse: true,
  },
  busy: {
    label: 'Busy',
    dotClass: 'bg-red-500',
    ringClass: 'ring-red-500/35',
    badgeClass: 'border-red-500/40 bg-[#1f0a0c] text-red-300',
    pulse: false,
  },
  offline: {
    label: 'Offline',
    dotClass: 'bg-slate-500',
    ringClass: 'ring-slate-500/20',
    badgeClass: 'border-[#263449] bg-[#101827] text-[#8896AB]',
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
    <div className="inline-flex items-center gap-1 rounded-xl border border-[#263449] bg-[#050B18] p-0.5">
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
                  ? 'bg-[#071f17] text-emerald-300 border border-emerald-500/40'
                  : 'bg-[#1f0a0c] text-red-300 border border-red-500/40'
                : 'text-[#8896AB] border border-transparent hover:text-white'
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
