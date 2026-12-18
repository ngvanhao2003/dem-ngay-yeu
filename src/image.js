/**
 * Compress images before saving: scale so the longest edge is at most MAX_EDGE (~1080 px), keeping orientation.
 *
 * Orientation: the image is loaded through an <img> element; modern browsers (Chrome 81+, Safari 13.1+,
 * Firefox 77+) apply EXIF rotation to both naturalWidth/naturalHeight and drawImage, so the canvas
 * receives the image already upright. Images with transparency get a white background before JPEG export.
 */
import { translator } from './i18n.js';

// Errors here are shown to the user, so they are bilingual.
const t = translator({
  en: {
    cantRead: "Couldn't read this image. Please choose a JPG, PNG or WebP image.",
    cantDecode: "Couldn't read the image",
    cantCompress: "This browser couldn't compress the image",
    badSize: 'Invalid image size',
  },
  vi: {
    cantRead: 'Không đọc được ảnh này. Hãy chọn ảnh JPG, PNG hoặc WebP.',
    cantDecode: 'Không đọc được ảnh',
    cantCompress: 'Trình duyệt không nén được ảnh',
    badSize: 'Kích thước ảnh không hợp lệ',
  },
});
export const MAX_EDGE = 1080;
export const JPEG_QUALITY = 0.85;
export const OUTPUT_MIME = 'image/jpeg';

/** Size after scaling down: longest edge <= maxEdge, aspect ratio kept, never scaled up. */
export function fitWithin(width, height, maxEdge = MAX_EDGE) {
  if (!(width > 0) || !(height > 0)) throw new RangeError(t('badSize'));
  const longest = Math.max(width, height);
  if (longest <= maxEdge) return { width, height };
  const scale = maxEdge / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** Load a File/Blob into { source, width, height } via an <img> element (EXIF handled by the browser). */
export async function loadImageFromBlob(blob) {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    if (typeof img.decode === 'function') {
      await img.decode();
    } else {
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = () => reject(new Error(t('cantDecode')));
      });
    }
    return { source: img, width: img.naturalWidth, height: img.naturalHeight };
  } catch {
    throw new Error(t('cantRead'));
  } finally {
    URL.revokeObjectURL(url);
  }
}

function defaultMakeCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

/**
 * Compress an image into a { key, mime, width, height, base64 } record ready for IndexedDB.
 * `deps.loadImage` and `deps.makeCanvas` can be replaced in tests (jsdom has no canvas).
 */
export async function compressImage(blob, key, deps = {}) {
  const loadImage = deps.loadImage ?? loadImageFromBlob;
  const makeCanvas = deps.makeCanvas ?? defaultMakeCanvas;
  const maxEdge = deps.maxEdge ?? MAX_EDGE;
  const quality = deps.quality ?? JPEG_QUALITY;

  const { source, width, height } = await loadImage(blob);
  const size = fitWithin(width, height, maxEdge);
  const canvas = makeCanvas(size.width, size.height);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size.width, size.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, size.width, size.height);
  const dataUrl = canvas.toDataURL(OUTPUT_MIME, quality);
  const prefix = `data:${OUTPUT_MIME};base64,`;
  if (!dataUrl.startsWith(prefix)) throw new Error(t('cantCompress'));
  return {
    key,
    mime: OUTPUT_MIME,
    width: size.width,
    height: size.height,
    base64: dataUrl.slice(prefix.length),
  };
}
