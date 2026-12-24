import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, CheckCircle2, Info, Link2, Lock, Play, Tv, Upload, X } from 'lucide-react';
import {
  PLATFORM_BY_ID,
  detectPlatformFromUrl,
  validatePlatformUrl,
} from '../utils/streamingPlatforms';
import { copyToClipboard } from '../utils/clipboard';
import AssetSvgIcon from './AssetSvgIcon';
import PlatformLogo from './PlatformLogo';
import VideoUploadForm from './VideoUploadForm';

export default function StreamingPlatformHub({
  mode = 'room', // 'room' | 'dashboard' | 'showcase'
  isHost = true,
  youtubeOnly = false,
  activeStream = null,
  onSubmitLink,
  submitting = false,
  serverError = '',
  serverSuccess = '',
  uploadState = null,
}) {
  const [activeOption, setActiveOption] = useState('youtube');
  const [urlInput, setUrlInput] = useState('');
  const [titleInput, setTitleInput] = useState('');
  const [validationError, setValidationError] = useState('');
  const [copiedActive, setCopiedActive] = useState(false);

  const canShowUpload = !youtubeOnly && Boolean(uploadState || mode === 'showcase');
  const effectiveOption = canShowUpload ? activeOption : 'youtube';

  const youtubePlatform = PLATFORM_BY_ID.youtube;
  const detectedFromInput = urlInput.trim() ? detectPlatformFromUrl(urlInput) : null;
  const detectedExternalPlatform =
    detectedFromInput && !detectedFromInput.embedSupported ? detectedFromInput : null;

  const activePlatformMeta = activeStream?.platform_id
    ? PLATFORM_BY_ID[activeStream.platform_id]
    : null;

  const handleUrlChange = (val) => {
    setUrlInput(val);
    setValidationError('');
  };

  const handlePasteFromClipboard = async () => {
    try {
      if (navigator?.clipboard?.readText) {
        const text = await navigator.clipboard.readText();
        if (text && text.trim()) {
          handleUrlChange(text.trim());
        }
      }
    } catch {
      // Clipboard read denied by browser
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setValidationError('');

    if (mode === 'showcase') {
      onSubmitLink?.({
        platformId: youtubePlatform.id,
        url: urlInput.trim(),
        title: titleInput.trim(),
      });
      return;
    }

    const result = validatePlatformUrl(urlInput, 'youtube');
    if (!result.valid) {
      if (result.detectedPlatform && !result.detectedPlatform.embedSupported) {
        setValidationError(
          `YouTube supports synchronized in-room playback. ${result.detectedPlatform.name} cannot be synchronized inside CINOVA and must open on its official website.`
        );
      } else {
        setValidationError(result.error);
      }
      return;
    }

    const ok = await onSubmitLink?.({
      platformId: result.platform.id,
      url: result.normalizedUrl,
      title: titleInput.trim(),
      platform: result.platform,
    });

    if (ok !== false) {
      setUrlInput('');
      setTitleInput('');
    }
  };

  const handleCopyActiveLink = async () => {
    if (!activeStream?.external_url) return;
    const ok = await copyToClipboard(activeStream.external_url);
    if (ok) {
      setCopiedActive(true);
      setTimeout(() => setCopiedActive(false), 2000);
    }
  };

  return (
    <section className="surface-card rounded-xl p-5 sm:p-7">
      {/* Section Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="inline-flex items-center gap-2 text-xs font-medium uppercase tracking-[0.16em] text-cinova-gold-text">
            <Tv className="h-3.5 w-3.5" strokeWidth={1.75} />
            Playback Options
          </p>
          <h2 className="font-display mt-1.5 text-lg font-semibold text-cinova-text sm:text-xl">
            {youtubeOnly ? 'Synchronized YouTube Playback' : 'Choose How You Want to Watch'}
          </h2>
          <p className="mt-1 max-w-2xl text-xs leading-relaxed text-cinova-secondary-text sm:text-sm">
            {youtubeOnly
              ? 'Add and watch YouTube videos together in real-time sync. Personal video uploads are disabled in Public Rooms.'
              : 'Watch YouTube videos together or upload your own video file for synchronized playback.'}
          </p>
        </div>

        {activeStream?.source_type === 'external' && activePlatformMeta && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-cinova-border bg-cinova-secondary px-3 py-2">
            <PlatformLogo platformId={activePlatformMeta.id} compact />
            <a
              href={activeStream.external_url}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-secondary inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium"
            >
              <AssetSvgIcon name="sitenavigate" className="h-3 w-3" />
              Open Official Site
            </a>
            <button
              type="button"
              onClick={handleCopyActiveLink}
              className="btn-secondary inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium"
            >
              {copiedActive ? <Check className="h-3 w-3 text-cinova-success" /> : <AssetSvgIcon name="paste" className="h-3 w-3" />}
              {copiedActive ? 'Copied' : 'Copy'}
            </button>
          </div>
        )}
      </div>

      {/* Disclosure */}
      <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-cinova-border bg-cinova-secondary px-4 py-3 text-xs leading-relaxed text-cinova-secondary-text">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-cinova-gold-text" strokeWidth={1.75} />
        <span>
          {youtubeOnly
            ? 'Public Rooms support synchronized YouTube links only. To upload personal video files, create or join a Private Room.'
            : 'YouTube links and uploaded video files support synchronized in-room playback inside CINOVA. Other streaming services open directly on their official websites.'}
        </span>
      </div>

      {/* Selector Cards */}
      {canShowUpload && (
        <div className="mt-5 grid gap-3 md:grid-cols-2">
          <button
            type="button"
            onClick={() => {
              setActiveOption('youtube');
              setValidationError('');
            }}
            aria-pressed={effectiveOption === 'youtube'}
            className={`flex flex-col justify-between gap-3 rounded-xl border p-4 text-left transition-colors ${
              effectiveOption === 'youtube'
                ? 'border-cinova-gold bg-cinova-gold-muted'
                : 'border-cinova-border bg-cinova-secondary hover:border-cinova-gold/60'
            }`}
          >
            <div className="flex w-full items-start justify-between gap-3">
              <PlatformLogo platformId="youtube" compact />
              <span className="badge-success shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider">
                Synced
              </span>
            </div>
            <div>
              <p className="font-display text-sm font-semibold text-cinova-text">In-Room Playback</p>
              <p className="mt-0.5 text-xs text-cinova-secondary-text">
                Paste a YouTube URL to watch together with live synchronized controls.
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveOption('upload');
              setValidationError('');
            }}
            aria-pressed={effectiveOption === 'upload'}
            className={`flex flex-col justify-between gap-3 rounded-xl border p-4 text-left transition-colors ${
              effectiveOption === 'upload'
                ? 'border-cinova-gold bg-cinova-gold-muted'
                : 'border-cinova-border bg-cinova-secondary hover:border-cinova-gold/60'
            }`}
          >
            <div className="flex w-full items-start justify-between gap-3">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-cinova-border bg-cinova-card text-cinova-gold-text">
                <Upload className="h-4 w-4" strokeWidth={1.75} />
              </div>
              <span className="badge-success shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider">
                Synced
              </span>
            </div>
            <div>
              <p className="font-display text-sm font-semibold text-cinova-text">
                Upload Your Own Video
              </p>
              <p className="mt-0.5 text-xs text-cinova-secondary-text">
                Upload a video file with instant preview and share it with your room.
              </p>
            </div>
          </button>
        </div>
      )}

      {/* Active Panel */}
      <div className="mt-4 rounded-xl border border-cinova-border bg-cinova-secondary p-4 sm:p-5">
        {effectiveOption === 'youtube' ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-cinova-border pb-3.5">
              <div className="flex flex-wrap items-center gap-3">
                <PlatformLogo platformId="youtube" compact />
                <span className="text-xs font-medium text-cinova-secondary-text">
                  Synchronized In-Room Player
                </span>
              </div>

              <a
                href={youtubePlatform.officialUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium"
              >
                <AssetSvgIcon name="sitenavigate" className="h-3.5 w-3.5" />
                Open YouTube
              </a>
            </div>

            {mode === 'showcase' ? (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs leading-relaxed text-cinova-secondary-text">
                  {youtubePlatform.limitationMessage}
                </p>
                <Link
                  to="/login"
                  className="btn-primary inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold"
                >
                  Sign In to Watch in Room
                </Link>
              </div>
            ) : !isHost && mode === 'room' ? (
              <div className="mt-4 flex items-center gap-2 rounded-lg border border-cinova-border bg-cinova-card px-3.5 py-3 text-xs text-cinova-secondary-text">
                <Lock className="h-4 w-4 shrink-0 text-cinova-gold-text" strokeWidth={1.75} />
                <span>
                  {youtubeOnly
                    ? 'Only the room host can load or change the YouTube video in this Public Room.'
                    : 'Only the room host can load or change the shared YouTube video. Any member can switch to Upload Your Own Video.'}
                </span>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="mt-4 space-y-3">
                {(validationError || serverError) && (
                  <div className="badge-danger flex items-start gap-2 rounded-lg p-3 text-xs">
                    <Info className="mt-0.5 h-4 w-4 shrink-0" />
                    <div className="flex-1">
                      <p>{validationError || serverError}</p>
                      {detectedExternalPlatform && (
                        <a
                          href={detectedExternalPlatform.officialUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-1.5 inline-flex items-center gap-1 font-semibold underline"
                        >
                          <AssetSvgIcon name="sitenavigate" className="h-3 w-3" />
                          Open {detectedExternalPlatform.name} Official Site
                        </a>
                      )}
                    </div>
                  </div>
                )}

                {serverSuccess && (
                  <div className="badge-success flex items-center gap-2 rounded-lg p-3 text-xs">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>{serverSuccess}</span>
                  </div>
                )}

                <div className="grid gap-3 md:grid-cols-12">
                  <div className="md:col-span-7">
                    <label className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] font-medium uppercase tracking-wider text-cinova-secondary-text">
                      <span>Paste YouTube URL</span>
                      {detectedExternalPlatform && (
                        <span className="rounded border border-cinova-border bg-cinova-card px-2 py-0.5 text-[10px] font-semibold normal-case text-cinova-text">
                          {detectedExternalPlatform.name} · External Only
                        </span>
                      )}
                    </label>
                    <div className="relative flex items-center">
                      <Link2 className="pointer-events-none absolute left-3 h-4 w-4 text-cinova-muted" />
                      <input
                        type="text"
                        inputMode="url"
                        value={urlInput}
                        onChange={(e) => handleUrlChange(e.target.value)}
                        placeholder={youtubePlatform.placeholder}
                        className="input-field min-h-[42px] w-full rounded-lg py-2.5 pl-9 pr-20 text-xs"
                      />
                      <div className="absolute right-2 flex items-center gap-1">
                        {urlInput ? (
                          <button
                            type="button"
                            onClick={() => handleUrlChange('')}
                            title="Clear URL"
                            className="rounded p-1 text-cinova-muted transition-colors hover:bg-cinova-elevated hover:text-cinova-text"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={handlePasteFromClipboard}
                            title="Paste link from clipboard"
                            className="btn-secondary inline-flex items-center gap-1 rounded px-2 py-1 text-[10px] font-medium"
                          >
                            <AssetSvgIcon name="paste" className="h-3 w-3" />
                            Paste
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="md:col-span-3">
                    <label className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-cinova-secondary-text">
                      Title (Optional)
                    </label>
                    <input
                      type="text"
                      value={titleInput}
                      onChange={(e) => setTitleInput(e.target.value)}
                      placeholder="e.g. Movie night"
                      maxLength={150}
                      className="input-field min-h-[42px] w-full rounded-lg px-3.5 py-2.5 text-xs"
                    />
                  </div>

                  <div className="flex items-end md:col-span-2">
                    <button
                      type="submit"
                      disabled={submitting || !urlInput.trim()}
                      className="btn-primary inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-lg px-4 py-2.5 text-xs font-semibold disabled:opacity-50"
                    >
                      <Play className="h-3.5 w-3.5" />
                      {submitting ? 'Loading...' : 'Watch'}
                    </button>
                  </div>
                </div>
              </form>
            )}
          </>
        ) : (
          <div className="min-w-0 max-w-full overflow-hidden">
            {mode === 'showcase' ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-display flex items-center gap-2 text-sm font-semibold text-cinova-text">
                    <Upload className="h-4 w-4 text-cinova-gold-text" strokeWidth={1.75} />
                    Upload Your Own Video
                  </h3>
                  <p className="mt-1 text-xs text-cinova-secondary-text">
                    Upload a video file and watch together in synchronized quality.
                  </p>
                </div>
                <Link
                  to="/login"
                  className="btn-primary inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold"
                >
                  Sign In to Upload Video
                </Link>
              </div>
            ) : uploadState ? (
              <VideoUploadForm
                onSubmit={uploadState.onSubmit}
                title={uploadState.title}
                onTitleChange={uploadState.onTitleChange}
                file={uploadState.file}
                onFileSelect={uploadState.onFileSelect}
                uploading={uploadState.uploading}
                uploadProgress={uploadState.uploadProgress}
                error={uploadState.error}
                success={uploadState.success}
                onDismissSuccess={uploadState.onDismissSuccess}
                heading="Upload Your Own Video"
                description={
                  mode === 'dashboard'
                    ? 'Upload a video file (MP4, WebM, MOV, MKV, M4V, OGV, or OGG) to launch a private synchronized room.'
                    : 'MP4, WebM, MOV, MKV, M4V, OGV, or OGG. Stays replayable for 7 days after room closes.'
                }
                submitLabel={mode === 'dashboard' ? 'Upload & Watch in Room' : 'Upload Video'}
              />
            ) : null}
          </div>
        )}
      </div>
    </section>
  );
}
