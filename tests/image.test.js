// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { MAX_EDGE, compressImage, fitWithin } from '../src/image.js';
import { getPhoto, putPhoto } from '../src/storage.js';
import { freshDb } from './helpers.js';

/** Canvas giả: ghi lại kích thước và các lệnh vẽ. */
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
  it('ảnh ngang lớn: cạnh dài về 1080', () => {
    expect(fitWithin(4000, 3000)).toEqual({ width: 1080, height: 810 });
  });
  it('ảnh dọc lớn: cạnh dài (chiều cao) về 1080', () => {
    expect(fitWithin(3024, 4032)).toEqual({ width: 810, height: 1080 });
  });
  it('ảnh nhỏ hơn 1080 giữ nguyên, không phóng to', () => {
    expect(fitWithin(600, 400)).toEqual({ width: 600, height: 400 });
    expect(fitWithin(1080, 1080)).toEqual({ width: 1080, height: 1080 });
  });
  it('ảnh rất dài vẫn có cạnh ngắn tối thiểu 1 px', () => {
    expect(fitWithin(10000, 2)).toEqual({ width: 1080, height: 1 });
  });
  it('kích thước sai thì ném lỗi', () => {
    expect(() => fitWithin(0, 100)).toThrow(RangeError);
  });
});

describe('compressImage', () => {
  it('vẽ ra canvas có cạnh dài 1080 px và trả về bản ghi JPEG', async () => {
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

  it('ảnh đã xoay theo hướng (cao hơn rộng) giữ đúng chiều dọc', async () => {
    const { calls, makeCanvas } = fakeCanvasFactory();
    const rec = await compressImage(new Blob(['x']), 'background', {
      loadImage: async () => ({ source: {}, width: 3024, height: 4032 }),
      makeCanvas,
    });
    expect(calls.size).toEqual({ w: 810, h: MAX_EDGE });
    expect(rec.height).toBeGreaterThan(rec.width);
  });

  it('ảnh sau khi nén (chứ không phải ảnh gốc) mới được lưu vào IndexedDB', async () => {
    const db = await freshDb();
    const { makeCanvas } = fakeCanvasFactory();
    const rec = await compressImage(new Blob(['gốc rất to']), 'avatar2', {
      loadImage: async () => ({ source: {}, width: 5000, height: 2500 }),
      makeCanvas,
    });
    await putPhoto(db, rec);
    const stored = await getPhoto(db, 'avatar2');
    expect(Math.max(stored.width, stored.height)).toBe(1080);
    expect(stored.base64).toBe('/9j/AAAA');
  });

  it('trình duyệt không xuất được JPEG thì báo lỗi', async () => {
    await expect(
      compressImage(new Blob(['x']), 'avatar1', {
        loadImage: async () => ({ source: {}, width: 10, height: 10 }),
        makeCanvas: () => ({ getContext: () => ({ fillRect() {}, drawImage() {} }), toDataURL: () => 'data:,' }),
      }),
    ).rejects.toThrow();
  });
});
