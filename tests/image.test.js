// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { setLanguage } from '../src/i18n.js';
import { MAX_EDGE, compressImage, fitWithin } from '../src/image.js';
import { getPhoto, putPhoto } from '../src/storage.js';
import { freshDb } from './helpers.js';

/** Fake canvas: records the size and the draw calls. */
function fakeCanvasFactory() {
  const calls = { size: null, draws: [] };
  const makeCanvas = (w, h) => {
    calls.size = { w, h };
    return {
      width: w,
      height: h,
      getContext: () => ({
        fillRect() {},
        drawImage: (...args) => calls.draws.push(args),
      }),
      toDataURL: (mime) => `data:${mime};base64,/9j/AAAA`,
    };
  };
  return { calls, makeCanvas };
}

describe('fitWithin', () => {
  it('large landscape image: longest edge scaled to 1080', () => {
    expect(fitWithin(4000, 3000)).toEqual({ width: 1080, height: 810 });
  });
  it('large portrait image: longest edge (height) scaled to 1080', () => {
    expect(fitWithin(3024, 4032)).toEqual({ width: 810, height: 1080 });
  });
  it('images under 1080 are kept as they are, never scaled up', () => {
    expect(fitWithin(600, 400)).toEqual({ width: 600, height: 400 });
    expect(fitWithin(1080, 1080)).toEqual({ width: 1080, height: 1080 });
  });
  it('a very long image still keeps a short edge of at least 1 px', () => {
    expect(fitWithin(10000, 2)).toEqual({ width: 1080, height: 1 });
  });
  it('throws on an invalid size', () => {
    expect(() => fitWithin(0, 100)).toThrow(RangeError);
  });
});

describe('image error messages follow the language', () => {
  afterEach(() => setLanguage('en', { persist: false }));
  const broken = () => ({
    loadImage: async () => ({ source: {}, width: 10, height: 10 }),
    makeCanvas: () => ({ getContext: () => ({ fillRect() {}, drawImage() {} }), toDataURL: () => 'data:,' }),
  });

  it('English by default, Vietnamese after switching', async () => {
    await expect(compressImage(new Blob(['x']), 'avatar1', broken())).rejects.toThrow("couldn't compress the image");
    setLanguage('vi', { persist: false });
    await expect(compressImage(new Blob(['x']), 'avatar1', broken())).rejects.toThrow('Trình duyệt không nén được ảnh');
  });
});

describe('compressImage', () => {
  it('draws onto a canvas with a 1080 px longest edge and returns a JPEG record', async () => {
    const { calls, makeCanvas } = fakeCanvasFactory();
    const source = { tag: 'img' };
    const rec = await compressImage(new Blob(['x']), 'avatar1', {
      loadImage: async () => ({ source, width: 4032, height: 3024 }),
      makeCanvas,
    });
    expect(calls.size).toEqual({ w: MAX_EDGE, h: 810 });
    expect(calls.draws[0]).toEqual([source, 0, 0, 1080, 810]);
    expect(rec).toEqual({ key: 'avatar1', mime: 'image/jpeg', width: 1080, height: 810, base64: '/9j/AAAA' });
  });

  it('an image already rotated upright (taller than wide) stays portrait', async () => {
    const { calls, makeCanvas } = fakeCanvasFactory();
    const rec = await compressImage(new Blob(['x']), 'background', {
      loadImage: async () => ({ source: {}, width: 3024, height: 4032 }),
      makeCanvas,
    });
    expect(calls.size).toEqual({ w: 810, h: MAX_EDGE });
    expect(rec.height).toBeGreaterThan(rec.width);
  });

  it('the compressed image (not the original) is what gets stored in IndexedDB', async () => {
    const db = await freshDb();
    const { makeCanvas } = fakeCanvasFactory();
    const rec = await compressImage(new Blob(['huge original']), 'avatar2', {
      loadImage: async () => ({ source: {}, width: 5000, height: 2500 }),
      makeCanvas,
    });
    await putPhoto(db, rec);
    const stored = await getPhoto(db, 'avatar2');
    expect(Math.max(stored.width, stored.height)).toBe(1080);
    expect(stored.base64).toBe('/9j/AAAA');
  });

  it('reports an error when the browser cannot export JPEG', async () => {
    await expect(
      compressImage(new Blob(['x']), 'avatar1', {
        loadImage: async () => ({ source: {}, width: 10, height: 10 }),
        makeCanvas: () => ({ getContext: () => ({ fillRect() {}, drawImage() {} }), toDataURL: () => 'data:,' }),
      }),
    ).rejects.toThrow();
  });
});
