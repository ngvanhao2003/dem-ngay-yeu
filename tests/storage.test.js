// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import {
  SCHEMA_VERSION,
  SETTINGS_KEY,
  SettingsError,
  defaultSettings,
  deletePhoto,
  getAllPhotos,
  getPhoto,
  loadSettings,
  parseSettings,
  putPhoto,
  replaceAllPhotos,
  saveSettings,
} from '../src/storage.js';
import { fakeJpeg, freshDb, memoryStorage, sampleSettings } from './helpers.js';

describe('cài đặt trong localStorage', () => {
  it('lưu rồi đọc lại giống hệt, kèm số phiên bản schema', () => {
    const storage = memoryStorage();
    const saved = saveSettings(sampleSettings(), storage);
    expect(JSON.parse(storage.getItem(SETTINGS_KEY)).schemaVersion).toBe(SCHEMA_VERSION);
    expect(loadSettings(storage)).toEqual(saved);
    expect(loadSettings(storage).people[0].name).toBe('An');
  });

  it('dùng được localStorage thật của jsdom', () => {
    localStorage.clear();
    saveSettings(sampleSettings({ startDate: '2025-03-01' }));
    expect(loadSettings().startDate).toBe('2025-03-01');
  });

  it('chưa có gì thì trả về mặc định và không ghi gì', () => {
    const storage = memoryStorage();
    expect(loadSettings(storage)).toEqual(defaultSettings());
    expect(storage.dump()).toEqual({});
  });

  it('dữ liệu hỏng hoặc từ phiên bản mới hơn: trả về mặc định, không xóa bản gốc', () => {
    const storage = memoryStorage();
    storage.setItem(SETTINGS_KEY, '{không phải json');
    expect(loadSettings(storage)).toEqual(defaultSettings());
    expect(storage.getItem(SETTINGS_KEY)).toBe('{không phải json');

    const newer = JSON.stringify({ ...sampleSettings(), schemaVersion: SCHEMA_VERSION + 1 });
    storage.setItem(SETTINGS_KEY, newer);
    expect(loadSettings(storage)).toEqual(defaultSettings());
    expect(storage.getItem(SETTINGS_KEY)).toBe(newer);
  });

  it('từ chối ngày không tồn tại, màu sai, chế độ đếm lạ', () => {
    expect(() => parseSettings(sampleSettings({ startDate: '2025-02-30' }))).toThrow(SettingsError);
    expect(() => parseSettings(sampleSettings({ themeColor: 'đỏ' }))).toThrow(SettingsError);
    expect(() => parseSettings(sampleSettings({ countMode: 'day2' }))).toThrow(SettingsError);
    expect(() => parseSettings(sampleSettings({ people: [] }))).toThrow(SettingsError);
  });

  it('ghi lỗi (đầy bộ nhớ) thì ném lỗi và giữ nguyên dữ liệu cũ', () => {
    const storage = memoryStorage();
    saveSettings(sampleSettings({ startDate: '2020-01-01' }), storage);
    storage.failWrites = true;
    expect(() => saveSettings(sampleSettings({ startDate: '2021-01-01' }), storage)).toThrow();
    expect(loadSettings(storage).startDate).toBe('2020-01-01');
  });
});

describe('ảnh trong IndexedDB', () => {
  it('ảnh vào rồi ra giống hệt', async () => {
    const db = await freshDb();
    const photo = fakeJpeg('avatar1', 3);
    await putPhoto(db, photo);
    expect(await getPhoto(db, 'avatar1')).toEqual(photo);
    expect(await getPhoto(db, 'avatar2')).toBeNull();
  });

  it('xóa ảnh và liệt kê theo thứ tự cố định', async () => {
    const db = await freshDb();
    await putPhoto(db, fakeJpeg('background', 1));
    await putPhoto(db, fakeJpeg('avatar2', 2));
    await putPhoto(db, fakeJpeg('avatar1', 3));
    expect((await getAllPhotos(db)).map((p) => p.key)).toEqual(['avatar1', 'avatar2', 'background']);
    await deletePhoto(db, 'avatar2');
    expect((await getAllPhotos(db)).map((p) => p.key)).toEqual(['avatar1', 'background']);
  });

  it('thay toàn bộ ảnh trong một giao dịch', async () => {
    const db = await freshDb();
    await putPhoto(db, fakeJpeg('avatar1', 1));
    await putPhoto(db, fakeJpeg('background', 2));
    await replaceAllPhotos(db, [fakeJpeg('avatar2', 9)]);
    expect(await getAllPhotos(db)).toEqual([fakeJpeg('avatar2', 9)]);
  });

  it('không nhận khóa ảnh lạ', async () => {
    const db = await freshDb();
    await expect(putPhoto(db, fakeJpeg('khac', 1))).rejects.toThrow();
  });
});
