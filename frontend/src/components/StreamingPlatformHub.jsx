import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, CheckCircle2, Link2, Lock, Sparkles, X } from 'lucide-react';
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
  activeStream = null,
  onSubmitLink,
  submitting = false,
  serverError = '',
  serverSuccess = '',
  uploadState = null,
  onPlatformOpen,
}) {
  const [activeOption, setActiveOption] = useState('youtube'); // 'youtube' | 'upload'
  const [urlInput, setUrlInput] = useState('');
  const [titleInput, setTitleInput] = useState('');
  const [validationError, setValidationError] = useState('');
  const [copiedActive, setCopiedActive] = useState(false);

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
      // Clipboard read denied by browser; user can paste manually with Ctrl+V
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
    <section className="rounded-2xl border border-[#263449] bg-[#101827] p-5 sm:p-7">
      {/* Section Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-[#263449] bg-[#050B18] px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-[#FFFFFF]">
            <AssetSvgIcon name="tv" className="h-3.5 w-3.5 text-[#00B7FF]" />
            Playback Options
          </div>
          <h2 className="font-display text-lg font-bold text-[#FFFFFF] sm:text-xl">
            Choose How You Want to Watch
          </h2>
          <p className="mt-1 max-w-2xl text-xs leading-relaxed text-[#A1AAB8] sm:text-sm">
            Watch YouTube videos together or upload your own video to stream in real-time sync.
          </p>
        </div>

        {activeStream?.source_type === 'external' && activePlatformMeta && (
          <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[#263449] bg-[#050B18] px-3.5 py-2">
            <PlatformLogo platformId={activePlatformMeta.id} compact />
            <a
              href={activeStream.external_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-lg border border-[#263449] bg-[#101827] px-2.5 py-1 text-[11px] font-bold text-[#FFFFFF] transition-colors hover:border-[#008CFF] hover:bg-[#0B1A33]"
            >
              <AssetSvgIcon name="sitenavigate" className="h-3 w-3 text-[#FFFFFF]" />
              Open Official Site
            </a>
            <button
              type="button"
              onClick={handleCopyActiveLink}
              className="inline-flex items-center gap-1 rounded-lg border border-[#263449] bg-[#101827] px-2.5 py-1 text-[11px] font-semibold text-[#FFFFFF] transition-colors hover:border-[#008CFF]"
            >
              {copiedActive ? (
                <Check className="h-3 w-3 text-emerald-400" />
              ) : (
                <AssetSvgIcon name="paste" className="h-3 w-3 text-[#FFFFFF]" />
              )}
              {copiedActive ? 'Copied!' : 'Copy'}
            </button>
          </div>
        )}
      </div>

      {/* Clear Playback Capability Disclosure */}
      <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#263449] bg-[#050B18] px-4 py-3 text-xs leading-relaxed text-[#A1AAB8]">
        <AssetSvgIcon name="info" className="mt-0.5 h-4 w-4 text-[#00B7FF]" />
        <span>
          Only YouTube links and uploaded video files support synchronized in-room playback inside
          CINOVA. External streaming services that do not permit embedding must be opened directly
          on their official websites and are not synchronized by CINOVA.
        </span>
      </div>

      {/* OPTION A & OPTION B Selector Cards (Synchronized In-Room Sources) */}
      <div className="mt-5 grid gap-3 md:grid-cols-2">
        {/* Option A: YouTube */}
        <button
          type="button"
          onClick={() => {
            setActiveOption('youtube');
            setValidationError('');
          }}
          aria-pressed={activeOption === 'youtube'}
          className={`flex flex-col justify-between gap-3 rounded-2xl border p-4 text-left transition-colors ${activeOption === 'youtube'
            ? 'border-[#008CFF] bg-[#0B1A33]'
            : 'border-[#263449] bg-[#050B18] hover:border-[#008CFF]'
            }`}
        >
          <div className="flex w-full items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <PlatformLogo platformId="youtube" compact />
            </div>
            <span className="shrink-0 rounded-full border border-emerald-500/40 bg-[#071f17] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
              Supported
            </span>
          </div>

          <div>
            <p className="font-display text-sm font-bold text-[#FFFFFF]">In-Room Playback</p>
            <p className="mt-0.5 text-xs text-[#A1AAB8]">
              Paste a YouTube URL to play inside the room with live synchronized controls.
            </p>
          </div>
        </button>

        {/* Option B: Upload Your Own Video */}
        <button
          type="button"
          onClick={() => {
            setActiveOption('upload');
            setValidationError('');
          }}
          aria-pressed={activeOption === 'upload'}
          className={`flex flex-col justify-between gap-3 rounded-2xl border p-4 text-left transition-colors ${activeOption === 'upload'
            ? 'border-[#008CFF] bg-[#0B1A33]'
            : 'border-[#263449] bg-[#050B18] hover:border-[#008CFF]'
            }`}
        >
          <div className="flex w-full items-start justify-between gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#263449] bg-[#101827] text-[#FFFFFF]">
              <AssetSvgIcon name="upload" className="h-4 w-4 text-[#00B7FF]" />
            </div>
            <span className="shrink-0 rounded-full border border-emerald-500/40 bg-[#071f17] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
              Supported
            </span>
          </div>

          <div>
            <p className="font-display text-sm font-bold text-[#FFFFFF]">Upload Your Own Video</p>
            <p className="mt-0.5 text-xs text-[#A1AAB8]">
              Upload a video file and watch together with your friends.
            </p>
          </div>
        </button>
      </div>

      {/* Active Form Panel for Option A (YouTube) or Option B (Upload) */}
      <div className="mt-4 rounded-2xl border border-[#263449] bg-[#050B18] p-4 sm:p-5">
        {activeOption === 'youtube' ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#263449] pb-3.5">
              <div className="flex flex-wrap items-center gap-3">
                <PlatformLogo platformId="youtube" compact />
                <span className="text-xs font-semibold text-[#FFFFFF]">In-Room Playback</span>
                <span className="rounded-full border border-emerald-500/40 bg-[#071f17] px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">
                  Supported
                </span>
              </div>

              <a
                href={youtubePlatform.officialUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold"
              >
                <AssetSvgIcon name="sitenavigate" className="h-3.5 w-3.5 text-[#FFFFFF]" />
                Open Official Site
              </a>
            </div>

            {mode === 'showcase' ? (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs leading-relaxed text-[#A1AAB8]">
                  {youtubePlatform.limitationMessage}
                </p>
                <Link
                  to="/login"
                  className="btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold"
                >
                  Sign In to Watch in Room
                </Link>
              </div>
            ) : !isHost && mode === 'room' ? (
              <div className="mt-4 flex items-center gap-2 rounded-xl border border-[#263449] bg-[#101827] px-3.5 py-3 text-xs text-[#A1AAB8]">
                <Lock className="h-4 w-4 shrink-0 text-[#00B7FF]" />
                <span>
                  Only the room host can load or change the shared YouTube video. Any member can
                  switch to Upload Your Own Video.
                </span>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="mt-4 space-y-3">
                {(validationError || serverError) && (
                  <div className="flex items-start gap-2 rounded-xl border border-red-500/45 bg-[#1c090c] p-3 text-xs text-red-200">
                    <AssetSvgIcon name="info" className="mt-0.5 h-4 w-4 text-red-400" />
                    <div className="flex-1">
                      <p>{validationError || serverError}</p>
                      {detectedExternalPlatform && (
                        <a
                          href={detectedExternalPlatform.officialUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-1.5 inline-flex items-center gap-1 font-bold text-[#FFFFFF] underline hover:text-[#00D4FF]"
                        >
                          <AssetSvgIcon name="sitenavigate" className="h-3 w-3 text-[#FFFFFF]" />
                          Open {detectedExternalPlatform.name} Official Site
                        </a>
                      )}
                    </div>
                  </div>
                )}

                {serverSuccess && (
                  <div className="flex items-center gap-2 rounded-xl border border-emerald-500/45 bg-[#071f17] p-3 text-xs text-emerald-200">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                    <span>{serverSuccess}</span>
                  </div>
                )}

                <div className="grid gap-3 md:grid-cols-12">
                  <div className="md:col-span-7">
                    <label className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wider text-[#A1AAB8]">
                      <span>Paste YouTube URL</span>
                      {detectedExternalPlatform && (
                        <span className="rounded-full border border-[#263449] bg-[#101827] px-2 py-0.5 text-[10px] font-bold normal-case text-[#FFFFFF]">
                          {detectedExternalPlatform.name} · External Only
                        </span>
                      )}
                    </label>
                    <div className="relative flex items-center">
                      <Link2 className="pointer-events-none absolute left-3.5 h-4 w-4 text-[#A1AAB8]" />
                      <input
                        type="text"
                        inputMode="url"
                        value={urlInput}
                        onChange={(e) => handleUrlChange(e.target.value)}
                        placeholder={youtubePlatform.placeholder}
                        className="input-field w-full rounded-xl py-2.5 pl-10 pr-20 text-xs"
                      />
                      <div className="absolute right-2 flex items-center gap-1">
                        {urlInput ? (
                          <button
                            type="button"
                            onClick={() => handleUrlChange('')}
                            title="Clear URL"
                            className="rounded-lg p-1 text-[#A1AAB8] transition-colors hover:bg-[#131D2D] hover:text-[#FFFFFF]"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={handlePasteFromClipboard}
                            title="Paste link from clipboard"
                            className="inline-flex items-center gap-1 rounded-lg border border-[#263449] bg-[#101827] px-2 py-1 text-[10px] font-semibold text-[#FFFFFF] transition-colors hover:border-[#008CFF] hover:bg-[#0B1A33]"
                          >
                            <AssetSvgIcon name="paste" className="h-3 w-3 text-[#FFFFFF]" />
                            Paste
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="md:col-span-3">
                    <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-[#A1AAB8]">
                      Title (Optional)
                    </label>
                    <input
                      type="text"
                      value={titleInput}
                      onChange={(e) => setTitleInput(e.target.value)}
                      placeholder="e.g. Movie night"
                      maxLength={150}
                      className="input-field w-full rounded-xl px-3.5 py-2.5 text-xs"
                    />
                  </div>

                  <div className="flex items-end md:col-span-2">
                    <button
                      type="submit"
                      disabled={submitting || !urlInput.trim()}
                      className="btn-primary inline-flex w-full items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-bold disabled:opacity-50"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      {submitting ? 'Loading...' : 'Watch in Room'}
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
                  <h3 className="font-display flex items-center gap-2 text-sm font-bold text-[#FFFFFF]">
                    <AssetSvgIcon name="upload" className="h-4 w-4 text-[#00B7FF]" />
                    Upload Your Own Video
                  </h3>
                  <p className="mt-1 text-xs text-[#A1AAB8]">
                    Upload a video file and watch together with your friends.
                  </p>
                </div>
                <Link
                  to="/login"
                  className="btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold"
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
                submitLabel={
                  mode === 'dashboard' ? 'Upload & Watch in Room' : 'Upload Video'
                }
              />
            ) : null}
          </div>
        )}
      </div>

    </section>
  );
}
