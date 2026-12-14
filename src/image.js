/**
 * Nén ảnh trước khi lưu: thu về cạnh dài tối đa MAX_EDGE (~1080 px), giữ đúng hướng ảnh.
 *
 * Hướng ảnh: ảnh được tải bằng thẻ <img>; trình duyệt hiện đại (Chrome 81+, Safari 13.1+,
 * Firefox 77+) tự xoay theo EXIF cho cả naturalWidth/naturalHeight lẫn drawImage, nên canvas
 * nhận ảnh đã đúng chiều. Ảnh có nền trong suốt được tô nền trắng trước khi xuất JPEG.
 */
export const MAX_EDGE = 1080;
export const JPEG_QUALITY = 0.85;
export const OUTPUT_MIME = 'image/jpeg';

/** Kích thước sau khi thu nhỏ: cạnh dài <= maxEdge, giữ tỉ lệ, không phóng to. */
export function fitWithin(width, height, maxEdge = MAX_EDGE) {
  if (!(width > 0) || !(height > 0)) throw new RangeError('Kích thước ảnh không hợp lệ');
  const longest = Math.max(width, height);
  if (longest <= maxEdge) return { width, height };
  const scale = maxEdge / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** Tải một File/Blob thành { source, width, height } bằng thẻ <img> (xử lý EXIF theo trình duyệt). */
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
        img.onerror = () => reject(new Error('Không đọc được ảnh'));
      });
    }
    return { source: img, width: img.naturalWidth, height: img.naturalHeight };
  } catch {
    throw new Error('Không đọc được ảnh này. Hãy chọn ảnh JPG, PNG hoặc WebP.');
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
 * Nén ảnh thành bản ghi { key, mime, width, height, base64 } sẵn sàng lưu vào IndexedDB.
 * `deps.loadImage` và `deps.makeCanvas` cho phép thay khi test (jsdom không có canvas).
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
  if (!dataUrl.startsWith(prefix)) throw new Error('Trình duyệt không nén được ảnh');
  return {
    key,
    mime: OUTPUT_MIME,
    width: size.width,
    height: size.height,
    base64: dataUrl.slice(prefix.length),
  };
}
