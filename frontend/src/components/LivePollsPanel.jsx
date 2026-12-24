import { useEffect, useState } from 'react';
import {
  BarChart3,
  CheckCircle2,
  Clock,
  Film,
  Loader2,
  Play,
  Plus,
  Scale,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';
import api from '../services/api';

const QUICK_TEMPLATES = [
  { label: 'Next video?', question: 'Which video should we play next?', type: 'video' },
  { label: 'Horror vs Comedy', question: 'Horror or Comedy?', type: 'general', options: ['Horror', 'Comedy', 'Action'] },
  { label: 'Break?', question: 'Continue watching or take a break?', type: 'general', options: ['Continue watching', 'Take a 5 min break'] },
];

export default function LivePollsPanel({
  roomId,
  videos = [],
  polls = [],
  onPollsChange,
  canCreate = true,
  isHost = false,
  winnerBanner = null,
  onDismissWinner,
}) {
  const [showCreate, setShowCreate] = useState(false);
  const [question, setQuestion] = useState('');
  const [durationSeconds, setDurationSeconds] = useState(60);
  const [autoPlayWinner, setAutoPlayWinner] = useState(true);
  const [options, setOptions] = useState([
    { label: '', videoId: '' },
    { label: '', videoId: '' },
  ]);
  const [submitting, setSubmitting] = useState(false);
  const [votingId, setVotingId] = useState(null);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [nowMs, setNowMs] = useState(Date.now());

  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const applyTemplate = (tpl) => {
    setError('');
    setQuestion(tpl.question);
    if (tpl.type === 'video' && videos.length >= 2) {
      setOptions(
        videos.slice(0, 5).map((v) => ({ label: v.title, videoId: String(v.id) }))
      );
      setAutoPlayWinner(true);
    } else if (tpl.options) {
      setOptions(tpl.options.map((lbl) => ({ label: lbl, videoId: '' })));
    }
    setShowCreate(true);
  };

  const handleOptionChange = (idx, field, val) => {
    setOptions((prev) =>
      prev.map((o, i) => {
        if (i !== idx) return o;
        if (field === 'videoId') {
          const matched = videos.find((v) => String(v.id) === String(val));
          return {
            ...o,
            videoId: val,
            label: !o.label.trim() && matched ? matched.title : o.label,
          };
        }
        return { ...o, [field]: val };
      })
    );
  };

  const handleCreatePoll = async (e) => {
    e.preventDefault();
    setError('');
    const cleanOpts = options
      .map((o) => ({ label: o.label.trim(), videoId: o.videoId ? Number(o.videoId) : null }))
      .filter((o) => o.label.length > 0);

    if (!question.trim()) {
      setError('Enter a poll question.');
      return;
    }
    if (cleanOpts.length < 2) {
      setError('Add at least 2 options.');
      return;
    }

    setSubmitting(true);
    try {
      const { data } = await api.post(`/rooms/${roomId}/polls`, {
        question: question.trim(),
        durationSeconds: Number(durationSeconds) || 60,
        autoPlayWinner,
        options: cleanOpts,
      });
      if (data?.poll) {
        onPollsChange?.((prev) => [data.poll, ...prev.filter((p) => p.id !== data.poll.id)]);
      }
      setQuestion('');
      setOptions([{ label: '', videoId: '' }, { label: '', videoId: '' }]);
      setShowCreate(false);
    } catch (err) {
      setError(err.response?.data?.message || 'Could not create poll.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVote = async (pollId, optionId) => {
    if (votingId) return;
    setError('');
    setSuccessMsg('');
    setVotingId(`${pollId}:${optionId}`);
    try {
      const { data } = await api.post(`/rooms/${roomId}/polls/${pollId}/vote`, { optionId });
      if (data?.poll) {
        onPollsChange?.((prev) => prev.map((p) => (p.id === data.poll.id ? data.poll : p)));
      }
      if (data?.voteAction === 'changed') {
        setSuccessMsg('Vote changed! Results updated for everyone.');
        setTimeout(() => setSuccessMsg(''), 2500);
      } else if (data?.voteAction === 'voted') {
        setSuccessMsg('Vote submitted!');
        setTimeout(() => setSuccessMsg(''), 2200);
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Could not record vote.');
      if (err.response?.status === 409) {
        try {
          const { data } = await api.get(`/rooms/${roomId}/polls`);
          if (Array.isArray(data?.polls)) onPollsChange?.(data.polls);
        } catch {
          // ignore secondary sync failure
        }
      }
    } finally {
      setVotingId(null);
    }
  };

  const handleCloseEarly = async (pollId) => {
    try {
      await api.post(`/rooms/${roomId}/polls/${pollId}/close`);
    } catch (err) {
      setError(err.response?.data?.message || 'Could not close poll.');
    }
  };

  const formatCountdown = (endsAtMs) => {
    const secs = Math.max(0, Math.floor((Number(endsAtMs || 0) - nowMs) / 1000));
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  return (
    <div className="space-y-3">
      {/* Winner Celebration Banner */}
      {winnerBanner && (
        <div className="animate-scale-pop relative overflow-hidden rounded-2xl border border-cinova-gold/60 bg-gradient-to-br from-[#1E1B14] via-[#202020] to-[#1d1035] p-3.5 ">
          <button
            type="button"
            onClick={onDismissWinner}
            aria-label="Dismiss winner banner"
            className="absolute right-2.5 top-2.5 rounded-lg p-1 text-cinova-muted hover-tint hover:text-cinova-text"
          >
            <X className="h-3.5 w-3.5" />
          </button>
          <div className="flex items-start gap-2.5 pr-6">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-cinova-warning-border bg-cinova-warning-bg text-cinova-warning">
              <Trophy className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-extrabold uppercase tracking-widest text-cinova-gold">
                {winnerBanner.resolvedByUploadOrder ? 'Tie Resolved by Upload Order' : 'Poll Winner Selected!'}
              </p>
              <p className="mt-0.5 truncate text-sm font-bold text-cinova-text">
                {winnerBanner.autoStartedVideo?.title || winnerBanner.winner?.label}
              </p>
              <p className="mt-0.5 text-[11px] text-cinova-secondary-text">
                {winnerBanner.resolvedByUploadOrder
                  ? `Playing ${(winnerBanner.tieQueue || []).map((v) => v.title).join(' → ')} in sync`
                  : `${winnerBanner.winner?.vote_count || 0} votes${
                      winnerBanner.autoStartedVideo
                        ? ` · Now playing "${winnerBanner.autoStartedVideo.title}" in sync!`
                        : ' · Results finalized.'
                    }`}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Header + Create Button */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <BarChart3 className="h-4 w-4 text-cinova-gold" />
          <h3 className="font-display text-sm font-bold text-cinova-text">Live Room Polls</h3>
          <span className="rounded-full border border-cinova-border bg-cinova-secondary px-2 py-0.5 text-[10px] font-bold text-cinova-gold">
            {polls.filter((p) => p.status === 'active').length} live
          </span>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className="btn-primary inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-[11px] font-bold"
          >
            {showCreate ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
            {showCreate ? 'Cancel' : 'New Poll'}
          </button>
        )}
      </div>

      {/* Quick Presets */}
      {canCreate && !showCreate && (
        <div className="flex flex-wrap gap-1.5">
          {QUICK_TEMPLATES.map((tpl) => (
            <button
              key={tpl.label}
              type="button"
              onClick={() => applyTemplate(tpl)}
              className="rounded-full border border-cinova-border bg-cinova-secondary px-2.5 py-1 text-[10px] font-semibold text-cinova-secondary-text transition-colors hover:border-cinova-gold hover:text-cinova-text"
            >
              + {tpl.label}
            </button>
          ))}
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-cinova-danger-border bg-cinova-danger-bg px-3 py-2 text-[11px] text-cinova-danger">
          {error}
        </div>
      )}

      {successMsg && !error && (
        <div className="rounded-xl border border-cinova-success-border bg-cinova-success-bg px-3 py-2 text-[11px] font-semibold text-cinova-success">
          {successMsg}
        </div>
      )}

      {/* Create Poll Form */}
      {showCreate && (
        <form
          onSubmit={handleCreatePoll}
          className="animate-scale-pop space-y-3 rounded-2xl border border-cinova-gold/60 bg-cinova-secondary p-3.5"
        >
          <div>
            <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-cinova-muted">
              Poll Question
            </label>
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="What should we watch next?"
              maxLength={280}
              className="input-field w-full rounded-xl px-3 py-2 text-xs"
            />
          </div>

          <div className="space-y-2">
            <label className="block text-[10px] font-bold uppercase tracking-wider text-cinova-muted">
              Options (link to uploaded videos for auto-play)
            </label>
            {options.map((opt, idx) => (
              <div key={idx} className="flex gap-1.5">
                <input
                  type="text"
                  value={opt.label}
                  onChange={(e) => handleOptionChange(idx, 'label', e.target.value)}
                  placeholder={`Option ${idx + 1}`}
                  maxLength={160}
                  className="input-field min-w-0 flex-1 rounded-xl px-2.5 py-1.5 text-xs"
                />
                {videos.length > 0 && (
                  <select
                    value={opt.videoId}
                    onChange={(e) => handleOptionChange(idx, 'videoId', e.target.value)}
                    className="input-field w-28 shrink-0 rounded-xl px-1.5 py-1.5 text-[10px]"
                    title="Link uploaded video to auto-play if this option wins"
                  >
                    <option value="">No video</option>
                    {videos.map((v) => (
                      <option key={v.id} value={v.id}>
                        #{v.playlist_order} {v.title}
                      </option>
                    ))}
                  </select>
                )}
                {options.length > 2 && (
                  <button
                    type="button"
                    onClick={() => setOptions((prev) => prev.filter((_, i) => i !== idx))}
                    className="rounded-xl border border-cinova-border px-2 text-cinova-muted hover:border-cinova-danger-border hover:text-cinova-danger"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}
            {options.length < 6 && (
              <button
                type="button"
                onClick={() => setOptions((prev) => [...prev, { label: '', videoId: '' }])}
                className="text-[11px] font-semibold text-cinova-gold hover:underline"
              >
                + Add option
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-cinova-border-subtle pt-2.5">
            <div className="flex items-center gap-2">
              <Clock className="h-3.5 w-3.5 text-cinova-gold" />
              <select
                value={durationSeconds}
                onChange={(e) => setDurationSeconds(Number(e.target.value))}
                className="input-field rounded-lg px-2 py-1 text-[11px]"
              >
                <option value={15}>15 sec</option>
                <option value={30}>30 sec</option>
                <option value={60}>1 min</option>
                <option value={120}>2 min</option>
                <option value={300}>5 min</option>
                <option value={600}>10 min</option>
              </select>
            </div>
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-cinova-secondary-text">
              <input
                type="checkbox"
                checked={autoPlayWinner}
                onChange={(e) => setAutoPlayWinner(e.target.checked)}
                className="accent-[#C5A45D]"
              />
              Auto-play winner
            </label>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="btn-primary inline-flex w-full items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold disabled:opacity-50"
          >
            {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
            Launch Live Poll
          </button>
        </form>
      )}

      {/* Poll List */}
      {polls.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-cinova-border bg-cinova-secondary p-5 text-center">
          <BarChart3 className="mx-auto h-6 w-6 text-cinova-muted" />
          <p className="mt-2 text-xs font-semibold text-cinova-text">No polls yet</p>
          <p className="mt-1 text-[11px] text-cinova-muted">
            Create a poll and let everyone vote — the winning video starts automatically!
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {polls.map((poll) => {
            const isActive = poll.status === 'active';
            const hasVoted = Boolean(poll.my_vote_option_id);
            const remainingText = formatCountdown(poll.ends_at_ms);

            return (
              <div
                key={poll.id}
                className={`rounded-2xl border p-3.5 transition-colors ${
                  isActive
                    ? 'border-cinova-gold/60 bg-cinova-gold-muted/60'
                    : poll.status === 'tied'
                      ? 'border-cinova-warning-border bg-cinova-warning-bg'
                      : 'border-cinova-border bg-cinova-secondary'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {poll.poll_type === 'tiebreaker' && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-cinova-warning-border bg-cinova-warning-bg px-2 py-0.5 text-[9px] font-bold uppercase text-cinova-warning">
                          <Scale className="h-2.5 w-2.5" /> Tie-Breaker
                        </span>
                      )}
                      {poll.auto_play_winner && poll.poll_type === 'video' && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-cinova-gold/40 bg-cinova-gold/15 px-2 py-0.5 text-[9px] font-bold uppercase text-cinova-gold">
                          <Play className="h-2.5 w-2.5" /> Auto-Play
                        </span>
                      )}
                    </div>
                    <h4 className="mt-1 text-xs font-bold leading-snug text-cinova-text">
                      {poll.question}
                    </h4>
                  </div>

                  <span
                    className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold ${
                      isActive
                        ? 'border-cinova-success-border bg-cinova-success-bg text-cinova-success'
                        : poll.status === 'tied'
                          ? 'border-cinova-warning-border bg-cinova-warning-bg text-cinova-warning'
                          : 'border-cinova-border bg-cinova-elevated text-cinova-muted'
                    }`}
                  >
                    <Clock className="h-2.5 w-2.5" />
                    {isActive ? remainingText : poll.status === 'tied' ? 'TIED' : 'ENDED'}
                  </span>
                </div>

                {/* Options with Animated Progress Bars */}
                <div className="mt-3 space-y-2">
                  {poll.options.map((opt) => {
                    const isMine = Number(poll.my_vote_option_id) === Number(opt.id);
                    const isWinner = Number(poll.winning_option_id) === Number(opt.id);
                    const isVotingThis = votingId === `${poll.id}:${opt.id}`;

                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={!isActive || Boolean(votingId) || isMine}
                        onClick={() => handleVote(poll.id, opt.id)}
                        title={
                          !isActive
                            ? 'Poll closed'
                            : isMine
                              ? 'Your current vote'
                              : hasVoted
                                ? 'Click to change your vote to this option'
                                : 'Click to vote for this option'
                        }
                        className={`relative w-full overflow-hidden rounded-xl border px-3 py-2 text-left transition-all ${
                          isWinner
                            ? 'border-cinova-gold bg-cinova-gold-muted'
                            : isMine
                              ? 'cursor-default border-emerald-500/60 bg-cinova-success-bg/70'
                              : isActive
                                ? 'cursor-pointer border-cinova-border bg-cinova-card hover:border-cinova-gold'
                                : 'cursor-default border-cinova-border-subtle bg-cinova-card/70'
                        }`}
                      >
                        <div
                          className={`absolute inset-y-0 left-0 transition-all duration-500 ease-out ${
                            isWinner
                              ? 'bg-gradient-to-r from-cinova-gold/45 to-cinova-gold/30'
                              : isMine
                                ? 'bg-emerald-500/20'
                                : 'bg-cinova-gold/18'
                          }`}
                          style={{ width: `${opt.percentage || 0}%` }}
                        />
                        <div className="relative flex items-center justify-between gap-2 text-xs">
                          <span className="flex min-w-0 items-center gap-1.5 font-semibold text-cinova-text">
                            {isWinner && <Trophy className="h-3.5 w-3.5 shrink-0 text-cinova-warning" />}
                            {isMine && !isWinner && <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-cinova-success" />}
                            {isVotingThis && <Loader2 className="h-3 w-3 shrink-0 animate-spin text-cinova-gold" />}
                            {opt.video_id && <Film className="h-3 w-3 shrink-0 text-cinova-gold" />}
                            <span className="truncate">{opt.label}</span>
                          </span>
                          <span className="shrink-0 font-mono text-[11px] font-bold text-cinova-secondary-text">
                            {opt.vote_count} <span className="text-cinova-muted">({opt.percentage}%)</span>
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Footer */}
                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-1 text-[10px] text-cinova-muted">
                  <span>
                    {poll.total_votes} {poll.total_votes === 1 ? 'vote' : 'votes'} · by {poll.creator_name}
                    {isActive && hasVoted && ' · Tap another option to change vote'}
                    {!isActive && poll.total_votes === 0 && ' · No votes (upload order fallback)'}
                    {poll.status === 'tied' &&
                      (poll.winning_option_id
                        ? ' · Tie resolved — playing in upload sequence'
                        : ' · Tie-breaker launched')}
                  </span>
                  {isActive && isHost && (
                    <button
                      type="button"
                      onClick={() => handleCloseEarly(poll.id)}
                      className="font-bold text-cinova-gold hover:underline"
                    >
                      Close now
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
