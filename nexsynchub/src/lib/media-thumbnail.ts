"use client";

const MAX_THUMB_DIMENSION = 480;
const THUMB_QUALITY = 0.72;
const THUMB_TIMEOUT_MS = 2500;
const MIN_IMAGE_BYTES_TO_THUMB = 30 * 1024;
const MAX_THUMB_BYTES = 450 * 1024;

function fitDimensions(width: number, height: number) {
  if (!width || !height) {
    return { width: MAX_THUMB_DIMENSION, height: MAX_THUMB_DIMENSION };
  }
  const scale = Math.min(1, MAX_THUMB_DIMENSION / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob(
      (jpegBlob) => resolve(jpegBlob),
      "image/jpeg",
      THUMB_QUALITY
    );
  });
}

function drawContained(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  width: number,
  height: number,
  fillDarkBackdrop = false
) {
  if (fillDarkBackdrop) {
    ctx.fillStyle = "#0F172A";
    ctx.fillRect(0, 0, width, height);
  }
  ctx.drawImage(source, 0, 0, width, height);
}

async function generateImageThumbnail(file: File): Promise<Blob | null> {
  if (file.type === "image/svg+xml" || file.size < MIN_IMAGE_BYTES_TO_THUMB) {
    return null;
  }

  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const hasAlphaChannel = file.type === "image/png" || file.type === "image/webp" || file.type === "image/gif";

  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      try {
        const { width, height } = fitDimensions(bitmap.width, bitmap.height);
        canvas.width = width;
        canvas.height = height;
        drawContained(ctx, bitmap, width, height, hasAlphaChannel);
      } finally {
        bitmap.close();
      }
      const blob = await canvasToBlob(canvas);
      return blob && blob.size < file.size && blob.size <= MAX_THUMB_BYTES
        ? blob
        : null;
    } catch {
      // Fall back to HTMLImageElement below
    }
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Image decode failed"));
      el.src = objectUrl;
    });

    const { width, height } = fitDimensions(img.naturalWidth, img.naturalHeight);
    canvas.width = width;
    canvas.height = height;
    drawContained(ctx, img, width, height, hasAlphaChannel);

    const blob = await canvasToBlob(canvas);
    return blob && blob.size < file.size && blob.size <= MAX_THUMB_BYTES
      ? blob
      : null;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function generateVideoThumbnail(file: File): Promise<Blob | null> {
  const objectUrl = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";

  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Video thumbnail timeout")), THUMB_TIMEOUT_MS);

      const cleanup = () => clearTimeout(timer);

      video.onloadedmetadata = () => {
        const targetTime =
          Number.isFinite(video.duration) && video.duration > 0.2
            ? Math.min(0.25, video.duration * 0.1)
            : 0;
        if (targetTime > 0) {
          video.currentTime = targetTime;
        }
      };

      video.onseeked = () => {
        cleanup();
        resolve();
      };

      video.onloadeddata = () => {
        if (video.currentTime === 0 && (!Number.isFinite(video.duration) || video.duration <= 0.2)) {
          cleanup();
          resolve();
        }
      };

      video.onerror = () => {
        cleanup();
        reject(new Error("Video decode failed"));
      };

      video.src = objectUrl;
    });

    if (!video.videoWidth || !video.videoHeight) {
      return null;
    }

    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    const { width, height } = fitDimensions(video.videoWidth, video.videoHeight);
    canvas.width = width;
    canvas.height = height;
    ctx.drawImage(video, 0, 0, width, height);

    const blob = await canvasToBlob(canvas);
    return blob && blob.size <= MAX_THUMB_BYTES ? blob : null;
  } catch {
    return null;
  } finally {
    video.pause();
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(objectUrl);
  }
}

export async function generateClientThumbnail(file: File): Promise<Blob | null> {
  if (typeof window === "undefined") return null;

  try {
    return await Promise.race([
      (async () => {
        if (file.type.startsWith("image/")) {
          return await generateImageThumbnail(file);
        }
        if (file.type.startsWith("video/")) {
          return await generateVideoThumbnail(file);
        }
        return null;
      })(),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), THUMB_TIMEOUT_MS)),
    ]);
  } catch {
    return null;
  }
}
