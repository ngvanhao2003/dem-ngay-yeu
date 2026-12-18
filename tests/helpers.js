import { IDBFactory } from 'fake-indexeddb';
import { openPhotoDb } from '../src/storage.js';

/** Fake localStorage that can be switched to fail on writes. */
export function memoryStorage() {
  const map = new Map();
  return {
    failWrites: false,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem(k, v) {
      if (this.failWrites) throw new Error('QuotaExceededError');
      map.set(k, String(v));
    },
    removeItem: (k) => map.delete(k),
    dump: () => Object.fromEntries(map),
  };
}

/** A brand-new photo database for each test. */
export function freshDb() {
  return openPhotoDb('test-db', new IDBFactory());
}

/** Fake photo with a genuine JPEG signature (FF D8 FF) so it passes validation. */
export function fakeJpeg(key, seed = 1) {
  const bytes = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, seed, seed + 1, seed + 2, 0xff, 0xd9]);
  return { key, mime: 'image/jpeg', width: 800 + seed, height: 1080, base64: bytes.toString('base64') };
}

export function sampleSettings(overrides = {}) {
  return {
    schemaVersion: 1,
    startDate: '2024-02-29',
    people: [
      { name: 'An', birthday: '1999-05-20' },
      { name: 'Bình', birthday: '' },
    ],
    countMode: 'day0',
    themeColor: '#3b82c4',
    createdAt: 1_700_000_000_000,
    lastBackupAt: null,
    reminderDismissedAt: null,
    ...overrides,
  };
}
