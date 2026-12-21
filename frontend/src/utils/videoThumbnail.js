/**
 * Generates a lightweight JPEG thumbnail data URL and reads video duration
 * directly in the browser before uploading a video file.
 */
export const extractVideoMetadataAndThumbnail = (file) =>
  new Promise((resolve) => {
    if (!file || typeof document === 'undefined') {
      resolve({ durationSeconds: null, thumbnailDataUrl: null });
      return;
    }

    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;
    let settled = false;

    const cleanup = () => {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // ignore
      }
      video.src = '';
    };

    const done = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutId);
      cleanup();
      resolve(result);
    };

    const timeoutId = setTimeout(() => {
      const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : null;
      done({ durationSeconds: dur, thumbnailDataUrl: null });
    }, 6000);

    video.onloadedmetadata = () => {
      const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : null;
      try {
        const targetTime = dur ? Math.min(2, Math.max(0.2, dur * 0.15)) : 0.2;
        video.currentTime = targetTime;
      } catch {
        done({ durationSeconds: dur, thumbnailDataUrl: null });
      }
    };

    video.onseeked = () => {
      const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : null;
      try {
        const canvas = document.createElement('canvas');
        const targetW = 320;
        const aspect = video.videoWidth && video.videoHeight ? video.videoHeight / video.videoWidth : 9 / 16;
        canvas.width = targetW;
        canvas.height = Math.round(targetW * aspect);
        const ctx = canvas.getContext('2d');
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
        done({
          durationSeconds: dur ? Number(dur.toFixed(2)) : null,
          thumbnailDataUrl: dataUrl && dataUrl.length <= 420000 ? dataUrl : null,
        });
      } catch {
        done({ durationSeconds: dur ? Number(dur.toFixed(2)) : null, thumbnailDataUrl: null });
      }
    };

    video.onerror = () => done({ durationSeconds: null, thumbnailDataUrl: null });
    video.src = url;
  });
