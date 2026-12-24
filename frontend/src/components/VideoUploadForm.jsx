import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  FileVideo,
  HardDrive,
  Loader2,
  Upload,
  X,
} from 'lucide-react';
import { formatFileSize } from '../utils/format';

// Matches backend/config/env.js & backend/middleware/uploadMiddleware.js exactly
const ALLOWED_EXTENSIONS = new Set([
  '.mp4',
  '.webm',
  '.mov',
  '.mkv',
  '.m4v',
  '.ogv',
  '.ogg',
]);

const ALLOWED_MIMES = new Set([
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'video/x-matroska',
  'video/x-m4v',
  'video/ogg',
  'application/octet-stream',
]);

const SUPPORTED_FORMAT_LABELS = ['MP4', 'WebM', 'MOV', 'MKV', 'M4V', 'OGV', 'OGG'];
const MAX_VIDEO_SIZE_BYTES = 2048 * 1024 * 1024;

function getFileExtension(filename = '') {
  const idx = filename.lastIndexOf('.');
  return idx >= 0 ? filename.slice(idx).toLowerCase() : '';
}

function validateSelectedVideo(candidate) {
  if (!candidate) return '';
  const ext = getFileExtension(candidate.name || '');
  const mime = (candidate.type || '').toLowerCase();

  if (!ALLOWED_EXTENSIONS.has(ext)) {
    return `Unsupported video format "${ext || 'unknown'}". Allowed formats: MP4, WebM, MOV, MKV, M4V, OGV, OGG.`;
  }

  if (mime && !ALLOWED_MIMES.has(mime) && !mime.startsWith('video/')) {
    return `Unsupported MIME type "${mime}". Please upload a valid video file.`;
  }

  if (candidate.size > MAX_VIDEO_SIZE_BYTES) {
    return 'Selected file exceeds the 2 GB (2048 MB) maximum upload limit.';
  }

  return '';
}

/**
 * Shared video file upload form with drag-and-drop and live local video preview.
 */
export default function VideoUploadForm({
  onSubmit,
  title,
  onTitleChange,
  file,
  onFileSelect,
  uploading = false,
  uploadProgress = 0,
  error = '',
  success = '',
  onDismissSuccess,
  submitLabel = 'Upload Video',
  heading = 'Upload Your Own Video',
  description = '',
  className = '',
}) {
  const fileInputRef = useRef(null);
  const dragCounterRef = useRef(0);
  const [isDragging, setIsDragging] = useState(false);
  const [localError, setLocalError] = useState('');
  const [previewUrl, setPreviewUrl] = useState('');

  useEffect(() => {
    if (!file) {
      setPreviewUrl('');
      return undefined;
    }
    const objectUrl = URL.createObjectURL(file);
    setPreviewUrl(objectUrl);
    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [file]);

  const handleIncomingFile = (candidate) => {
    setLocalError('');
    if (!candidate) {
      if (fileInputRef.current) fileInputRef.current.value = '';
      onFileSelect(null);
      return;
    }

    const validationMsg = validateSelectedVideo(candidate);
    if (validationMsg) {
      setLocalError(validationMsg);
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    onFileSelect(candidate);
  };

  const handleDragEnter = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (uploading) return;
    dragCounterRef.current += 1;
    setIsDragging(true);
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (uploading) return;
    e.dataTransfer.dropEffect = 'copy';
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);
    if (dragCounterRef.current === 0) {
      setIsDragging(false);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current = 0;
    setIsDragging(false);
    if (uploading) return;

    const droppedFile = e.dataTransfer?.files?.[0] || null;
    if (droppedFile) {
      handleIncomingFile(droppedFile);
    }
  };

  const openFilePicker = () => {
    if (uploading) return;
    fileInputRef.current?.click();
  };

  const displayError = localError || error;
  const selectedExt = file ? getFileExtension(file.name).replace('.', '').toUpperCase() : '';

  return (
    <form onSubmit={onSubmit} className={`min-w-0 max-w-full ${className}`}>
      {heading && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display flex min-w-0 items-center gap-2 text-sm font-semibold text-cinova-text">
            <Upload className="h-4 w-4 shrink-0 text-cinova-gold-text" strokeWidth={1.75} />
            <span className="break-words">{heading}</span>
          </h3>
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-cinova-border bg-cinova-card px-2.5 py-0.5 text-[10px] font-medium text-cinova-secondary-text">
            <Clock className="h-3 w-3 shrink-0 text-cinova-gold-text" strokeWidth={1.75} />
            7-Day Retention
          </span>
        </div>
      )}
      {description && <p className="mt-1 break-words text-xs text-cinova-secondary-text">{description}</p>}

      {displayError && (
        <div
          role="alert"
          className="badge-danger mt-3 flex min-w-0 items-start justify-between gap-2 rounded-lg p-3 text-xs"
        >
          <span className="flex min-w-0 flex-1 items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="min-w-0 break-words [overflow-wrap:anywhere]">{displayError}</span>
          </span>
          {localError && (
            <button
              type="button"
              onClick={() => setLocalError('')}
              aria-label="Dismiss validation error"
              className="shrink-0 rounded p-1 hover:opacity-80"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}

      {success && !displayError && (
        <div
          role="status"
          className="badge-success mt-3 flex min-w-0 items-start justify-between gap-2 rounded-lg p-3 text-xs"
        >
          <span className="flex min-w-0 flex-1 items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="min-w-0 break-words [overflow-wrap:anywhere]">{success}</span>
          </span>
          {onDismissSuccess && (
            <button
              type="button"
              onClick={onDismissSuccess}
              aria-label="Dismiss upload notice"
              className="shrink-0 rounded p-1 hover:opacity-80"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}

      <div className="mt-4 min-w-0 space-y-3.5">
        <div className="min-w-0">
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1 text-[11px] font-medium uppercase tracking-wider text-cinova-secondary-text">
            <label htmlFor="cinova-video-title-input">Video Title (Optional)</label>
            <span className="font-mono text-[10px] font-normal text-cinova-muted">
              {title.length}/150
            </span>
          </div>
          <input
            id="cinova-video-title-input"
            type="text"
            value={title}
            disabled={uploading}
            onChange={(e) => onTitleChange(e.target.value)}
            placeholder="e.g. Friday Movie Night"
            maxLength={150}
            className="input-field min-h-[42px] w-full min-w-0 rounded-lg px-3.5 py-2.5 text-xs disabled:cursor-not-allowed disabled:opacity-60"
          />
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".mp4,.webm,.mov,.mkv,.m4v,.ogv,.ogg,video/*"
          disabled={uploading}
          onChange={(e) => handleIncomingFile(e.target.files?.[0] || null)}
          className="sr-only"
        />

        {/* Drag-and-Drop Zone + Local Video Preview */}
        <div
          role={!file && !uploading ? 'button' : undefined}
          tabIndex={!file && !uploading ? 0 : undefined}
          onClick={!file && !uploading ? openFilePicker : undefined}
          onKeyDown={(e) => {
            if (!file && !uploading && (e.key === 'Enter' || e.key === ' ')) {
              e.preventDefault();
              openFilePicker();
            }
          }}
          onDragEnter={handleDragEnter}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`min-w-0 overflow-hidden rounded-xl border border-dashed p-4 transition-colors sm:p-6 ${
            isDragging
              ? 'border-cinova-gold bg-cinova-gold-muted'
              : file
                ? 'border-cinova-border bg-cinova-card'
                : 'cursor-pointer border-cinova-border bg-cinova-card hover:border-cinova-gold'
          } ${uploading ? 'opacity-85' : ''}`}
        >
          {file ? (
            <div className="min-w-0 space-y-4">
              {previewUrl && (
                <div className="overflow-hidden rounded-lg border border-cinova-border bg-black">
                  <video
                    src={previewUrl}
                    controls
                    preload="metadata"
                    className="aspect-video w-full object-contain"
                  />
                </div>
              )}

              <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-cinova-border bg-cinova-secondary text-cinova-gold-text">
                    <FileVideo className="h-5 w-5" strokeWidth={1.75} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p
                      title={file.name}
                      className="line-clamp-1 break-words text-xs font-semibold text-cinova-text"
                    >
                      {file.name}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-cinova-secondary-text">
                      {selectedExt && (
                        <span className="badge-gold shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold">
                          {selectedExt}
                        </span>
                      )}
                      <span className="shrink-0">{formatFileSize(file.size)}</span>
                    </div>
                  </div>
                </div>

                {!uploading && (
                  <div className="flex w-full shrink-0 items-center gap-2 sm:w-auto">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openFilePicker();
                      }}
                      className="btn-secondary inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium sm:flex-initial"
                    >
                      Change
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleIncomingFile(null);
                      }}
                      aria-label="Remove selected file"
                      title="Remove selected file"
                      className="btn-secondary inline-flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-lg hover:border-cinova-danger hover:text-cinova-danger"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-3 text-center">
              <div
                className={`flex h-12 w-12 items-center justify-center rounded-xl border transition-colors ${
                  isDragging
                    ? 'border-cinova-gold bg-cinova-gold text-cinova-on-gold'
                    : 'border-cinova-border bg-cinova-secondary text-cinova-gold-text'
                }`}
              >
                <Upload className="h-5 w-5" strokeWidth={1.75} />
              </div>

              <p className="font-display mt-3.5 text-sm font-semibold text-cinova-text">
                {isDragging ? 'Drop your video file here' : 'Drag and drop a video file'}
              </p>
              <p className="mt-1 max-w-xs text-xs text-cinova-secondary-text">
                or browse from your device for synchronized playback
              </p>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  openFilePicker();
                }}
                className="btn-secondary mt-4 inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-xs font-medium sm:w-auto"
              >
                <FileVideo className="h-3.5 w-3.5 text-cinova-gold-text" strokeWidth={1.75} />
                <span>Choose Video File</span>
              </button>
            </div>
          )}
        </div>

        {/* Supported Formats Strip */}
        <div className="flex flex-col gap-2 rounded-lg border border-cinova-border bg-cinova-card px-3.5 py-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] font-medium uppercase tracking-wider text-cinova-muted">
              Formats:
            </span>
            {SUPPORTED_FORMAT_LABELS.map((fmt) => (
              <span
                key={fmt}
                className="rounded border border-cinova-border bg-cinova-secondary px-1.5 py-0.5 font-mono text-[10px] font-medium text-cinova-secondary-text"
              >
                {fmt}
              </span>
            ))}
          </div>
          <span className="inline-flex shrink-0 items-center gap-1 text-[10px] font-medium text-cinova-muted">
            <HardDrive className="h-3 w-3 shrink-0 text-cinova-gold-text" strokeWidth={1.75} />
            Max 2 GB
          </span>
        </div>

        {/* Upload Progress */}
        {uploading && (
          <div
            role="status"
            aria-live="polite"
            className="min-w-0 rounded-lg border border-cinova-border bg-cinova-card p-3.5"
          >
            <div className="mb-2 flex items-center justify-between gap-2 text-xs">
              <span className="inline-flex min-w-0 items-center gap-2 font-medium text-cinova-text">
                <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-cinova-gold-text" />
                <span className="truncate">
                  {uploadProgress >= 100
                    ? 'Finalizing video in room...'
                    : 'Uploading video to room...'}
                </span>
              </span>
              <span className="shrink-0 font-mono font-semibold text-cinova-gold-text">
                {uploadProgress}%
              </span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-cinova-secondary">
              <div
                className="h-full rounded-full bg-cinova-gold transition-all duration-200"
                style={{ width: `${Math.min(100, Math.max(0, uploadProgress))}%` }}
              />
            </div>
          </div>
        )}

        <button
          type="submit"
          disabled={uploading || !file}
          className="btn-primary inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50"
        >
          {uploading ? (
            <>
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
              <span>
                {uploadProgress >= 100 ? 'Finalizing...' : `Uploading (${uploadProgress}%)...`}
              </span>
            </>
          ) : (
            <>
              <Upload className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
              <span>{submitLabel}</span>
            </>
          )}
        </button>
      </div>
    </form>
  );
}
