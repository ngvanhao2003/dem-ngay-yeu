// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { setLanguage } from '../src/i18n.js';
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

describe('settings in localStorage', () => {
  it('saves then reads back identically, with the schema version', () => {
    const storage = memoryStorage();
    const saved = saveSettings(sampleSettings(), storage);
    expect(JSON.parse(storage.getItem(SETTINGS_KEY)).schemaVersion).toBe(SCHEMA_VERSION);
    expect(loadSettings(storage)).toEqual(saved);
    expect(loadSettings(storage).people[0].name).toBe('An');
  });

  it('works with the real jsdom localStorage', () => {
    localStorage.clear();
    saveSettings(sampleSettings({ startDate: '2025-03-01' }));
    expect(loadSettings().startDate).toBe('2025-03-01');
  });

  it('returns the defaults and writes nothing when nothing is stored', () => {
    const storage = memoryStorage();
    expect(loadSettings(storage)).toEqual(defaultSettings());
    expect(storage.dump()).toEqual({});
  });

  it('corrupt or newer-version data: returns the defaults and keeps the original', () => {
    const storage = memoryStorage();
    storage.setItem(SETTINGS_KEY, '{not json');
    expect(loadSettings(storage)).toEqual(defaultSettings());
    expect(storage.getItem(SETTINGS_KEY)).toBe('{not json');

    const newer = JSON.stringify({ ...sampleSettings(), schemaVersion: SCHEMA_VERSION + 1 });
    storage.setItem(SETTINGS_KEY, newer);
    expect(loadSettings(storage)).toEqual(defaultSettings());
    expect(storage.getItem(SETTINGS_KEY)).toBe(newer);
  });

  it('rejects a nonexistent date, a bad color and an unknown count mode', () => {
    expect(() => parseSettings(sampleSettings({ startDate: '2025-02-30' }))).toThrow(SettingsError);
    expect(() => parseSettings(sampleSettings({ themeColor: 'red' }))).toThrow(SettingsError);
    expect(() => parseSettings(sampleSettings({ countMode: 'day2' }))).toThrow(SettingsError);
    expect(() => parseSettings(sampleSettings({ people: [] }))).toThrow(SettingsError);
  });

  it('a failed write (storage full) throws and keeps the old data', () => {
    const storage = memoryStorage();
    saveSettings(sampleSettings({ startDate: '2020-01-01' }), storage);
    storage.failWrites = true;
    expect(() => saveSettings(sampleSettings({ startDate: '2021-01-01' }), storage)).toThrow();
    expect(loadSettings(storage).startDate).toBe('2020-01-01');
  });
});

describe('settings error messages follow the language', () => {
  afterEach(() => setLanguage('en', { persist: false }));

  it('English by default, Vietnamese after switching', () => {
    expect(() => parseSettings(sampleSettings({ people: [] }))).toThrow('Exactly 2 people are required');
    setLanguage('vi', { persist: false });
    expect(() => parseSettings(sampleSettings({ people: [] }))).toThrow('Cần đúng 2 người');
  });
});

describe('photos in IndexedDB', () => {
  it('a photo goes in and comes out identical', async () => {
    const db = await freshDb();
    const photo = fakeJpeg('avatar1', 3);
    await putPhoto(db, photo);
    expect(await getPhoto(db, 'avatar1')).toEqual(photo);
    expect(await getPhoto(db, 'avatar2')).toBeNull();
  });

  it('deletes photos and lists them in a fixed order', async () => {
    const db = await freshDb();
    await putPhoto(db, fakeJpeg('background', 1));
    await putPhoto(db, fakeJpeg('avatar2', 2));
    await putPhoto(db, fakeJpeg('avatar1', 3));
    expect((await getAllPhotos(db)).map((p) => p.key)).toEqual(['avatar1', 'avatar2', 'background']);
    await deletePhoto(db, 'avatar2');
    expect((await getAllPhotos(db)).map((p) => p.key)).toEqual(['avatar1', 'background']);
  });

  it('replaces all photos in one transaction', async () => {
    const db = await freshDb();
    await putPhoto(db, fakeJpeg('avatar1', 1));
    await putPhoto(db, fakeJpeg('background', 2));
    await replaceAllPhotos(db, [fakeJpeg('avatar2', 9)]);
    expect(await getAllPhotos(db)).toEqual([fakeJpeg('avatar2', 9)]);
  });

  it('rejects an unknown photo key', async () => {
    const db = await freshDb();
    await expect(putPhoto(db, fakeJpeg('other', 1))).rejects.toThrow();
  });
});
