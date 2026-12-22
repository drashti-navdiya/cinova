import { useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileVideo,
  HardDrive,
  Loader2,
  X,
} from 'lucide-react';
import AssetSvgIcon from './AssetSvgIcon';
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
const MAX_VIDEO_SIZE_BYTES = 2048 * 1024 * 1024; // 2 GB default limit in backend/config/env.js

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
 * Shared video file upload form preserving CINOVA's file validation,
 * upload API progress tracking, and 7-day retention policy.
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
          <h3 className="font-display flex min-w-0 items-center gap-2 text-sm font-bold text-[#FFFFFF]">
            <AssetSvgIcon name="upload" className="h-4 w-4 shrink-0 text-[#00B7FF]" />
            <span className="break-words">{heading}</span>
          </h3>
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#263449] bg-[#050B18] px-2.5 py-0.5 text-[10px] font-semibold text-[#A1AAB8]">
            <AssetSvgIcon name="time" className="h-3 w-3 shrink-0 text-[#00B7FF]" />
            7-Day Retention
          </span>
        </div>
      )}
      {description && <p className="mt-1 break-words text-xs text-[#A1AAB8]">{description}</p>}

      {displayError && (
        <div
          role="alert"
          className="mt-3 flex min-w-0 items-start justify-between gap-2 rounded-xl border border-red-500/45 bg-[#1c090c] p-3 text-xs text-red-200"
        >
          <span className="flex min-w-0 flex-1 items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
            <span className="min-w-0 break-words [overflow-wrap:anywhere]">{displayError}</span>
          </span>
          {localError && (
            <button
              type="button"
              onClick={() => setLocalError('')}
              aria-label="Dismiss validation error"
              className="shrink-0 rounded-lg p-1 text-red-300 transition-colors hover:bg-white/10 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}

      {success && !displayError && (
        <div
          role="status"
          className="mt-3 flex min-w-0 items-start justify-between gap-2 rounded-xl border border-emerald-500/45 bg-[#071f17] p-3 text-xs text-emerald-200"
        >
          <span className="flex min-w-0 flex-1 items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
            <span className="min-w-0 break-words [overflow-wrap:anywhere]">{success}</span>
          </span>
          {onDismissSuccess && (
            <button
              type="button"
              onClick={onDismissSuccess}
              aria-label="Dismiss upload notice"
              className="shrink-0 rounded-lg p-1 text-emerald-300 transition-colors hover:bg-white/10 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}

      <div className="mt-4 min-w-0 space-y-3.5">
        <div className="min-w-0">
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1 text-[11px] font-semibold uppercase tracking-wider text-[#A1AAB8]">
            <label htmlFor="cinova-video-title-input">Video Title (Optional)</label>
            <span className="font-mono text-[10px] font-normal text-[#718096]">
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
            className="input-field min-h-[42px] w-full min-w-0 rounded-xl px-3.5 py-2.5 text-xs disabled:cursor-not-allowed disabled:opacity-60"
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

        {/* Drag-and-Drop Zone */}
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
          className={`min-w-0 overflow-hidden rounded-xl border border-dashed p-3.5 transition-colors sm:p-5 ${isDragging
            ? 'border-[#00D4FF] bg-[#0B1A33]'
            : file
              ? 'border-[#263449] bg-[#050B18]'
              : 'cursor-pointer border-[#263449] bg-[#050B18] hover:border-[#008CFF] hover:bg-[#131D2D]'
            } ${uploading ? 'opacity-85' : ''}`}
        >
          {file ? (
            <div className="min-w-0 space-y-3">
              <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#263449] bg-[#131D2D] text-[#00B7FF] sm:h-11 sm:w-11">
                    <FileVideo className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p
                      title={file.name}
                      className="line-clamp-2 break-words text-xs font-bold leading-snug text-[#FFFFFF] [overflow-wrap:anywhere]"
                    >
                      {file.name}
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[#A1AAB8]">
                      {selectedExt && (
                        <span className="shrink-0 rounded-md border border-[#263449] bg-[#131D2D] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#00D4FF]">
                          {selectedExt}
                        </span>
                      )}
                      <span className="shrink-0">{formatFileSize(file.size)}</span>
                      {file.type && (
                        <span className="max-w-full break-all font-mono text-[10px] text-[#718096]">
                          {file.type}
                        </span>
                      )}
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
                      className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#263449] bg-[#131D2D] px-3 py-2 text-xs font-semibold text-[#FFFFFF] transition-colors hover:border-[#008CFF] hover:bg-[#0B1A33] sm:min-h-[36px] sm:flex-initial sm:text-[11px]"
                    >
                      <AssetSvgIcon name="file" className="h-3.5 w-3.5 shrink-0 text-[#00B7FF]" />
                      <span>Change</span>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleIncomingFile(null);
                      }}
                      aria-label="Remove selected file"
                      title="Remove selected file"
                      className="inline-flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-lg border border-[#263449] bg-[#131D2D] p-2 text-[#A1AAB8] transition-colors hover:border-red-500/45 hover:bg-[#1c090c] hover:text-red-200 sm:min-h-[36px] sm:min-w-[36px]"
                    >
                      <X className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                    </button>
                  </div>
                )}
              </div>

              {!uploading && (
                <p className="border-t border-[#1B263B] pt-2 text-[11px] text-[#718096]">
                  Tap Change or drop another video file here to replace your selection.
                </p>
              )}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-2 text-center">
              <div
                className={`flex h-12 w-12 items-center justify-center rounded-2xl border transition-colors ${isDragging
                  ? 'border-[#00D4FF] bg-[#008CFF] text-[#FFFFFF]'
                  : 'border-[#263449] bg-[#131D2D] text-[#00B7FF]'
                  }`}
              >
                <AssetSvgIcon name="upload" className="h-5 w-5" />
              </div>

              <p className="font-display mt-3 text-xs font-bold text-[#FFFFFF] sm:text-sm">
                {isDragging ? 'Drop your video file here' : 'Select or drop a video file'}
              </p>
              <p className="mt-1 max-w-xs text-[11px] text-[#A1AAB8]">
                Browse from your device to upload for synchronized playback
              </p>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  openFilePicker();
                }}
                className="btn-secondary mt-3.5 inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold sm:w-auto"
              >
                <AssetSvgIcon name="file" className="h-3.5 w-3.5 shrink-0 text-[#00B7FF]" />
                <span>Choose Video</span>
              </button>
            </div>
          )}
        </div>

        {/* Supported Formats & Limits Strip */}
        <div className="flex flex-col gap-2 rounded-xl border border-[#1B263B] bg-[#050B18] px-3 py-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#718096]">
              Formats:
            </span>
            {SUPPORTED_FORMAT_LABELS.map((fmt) => (
              <span
                key={fmt}
                className="rounded-md border border-[#263449] bg-[#131D2D] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#A1AAB8]"
              >
                {fmt}
              </span>
            ))}
          </div>
          <span className="inline-flex shrink-0 items-center gap-1 text-[10px] font-medium text-[#718096]">
            <HardDrive className="h-3 w-3 shrink-0 text-[#00B7FF]" />
            Max 2 GB
          </span>
        </div>

        {/* Upload Progress */}
        {uploading && (
          <div
            role="status"
            aria-live="polite"
            className="min-w-0 rounded-xl border border-[#263449] bg-[#050B18] p-3.5"
          >
            <div className="mb-2 flex items-center justify-between gap-2 text-xs">
              <span className="inline-flex min-w-0 items-center gap-2 font-semibold text-[#FFFFFF]">
                <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#00B7FF]" />
                <span className="truncate">
                  {uploadProgress >= 100
                    ? 'Finalizing video in room...'
                    : 'Uploading video to room...'}
                </span>
              </span>
              <span className="shrink-0 font-mono font-bold text-[#00D4FF]">{uploadProgress}%</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-[#131D2D]">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#0066FF] via-[#008CFF] to-[#00D4FF] transition-all duration-200"
                style={{ width: `${Math.min(100, Math.max(0, uploadProgress))}%` }}
              />
            </div>
          </div>
        )}

        <button
          type="submit"
          disabled={uploading || !file}
          className="btn-primary inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-50"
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
              <AssetSvgIcon name="upload" className="h-3.5 w-3.5 shrink-0 text-[#FFFFFF]" />
              <span>{submitLabel}</span>
            </>
          )}
        </button>
      </div>
    </form>
  );
}
