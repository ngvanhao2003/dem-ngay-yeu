/**
 * Local storage:
 * - Settings: localStorage, with a schema version (SCHEMA_VERSION) and an upgrade mechanism (MIGRATIONS).
 * - Photos: IndexedDB (already compressed by image.js); each photo is { key, mime, width, height, base64 }.
 * No server, no accounts: all data stays on the device.
 */
import { COUNT_MODES, DEFAULT_COUNT_MODE, isValidDateKey } from './date-utils.js';
import { translator } from './i18n.js';

// Messages here can reach the user (settings errors surface through backup import), so they are bilingual.
const t = translator({
  en: {
    field: ({ field }) => `Invalid field: ${field}`,
    personMissing: ({ n }) => `Missing details for person ${n}`,
    personName: ({ n }) => `Invalid name for person ${n}`,
    personBirthday: ({ n }) => `Invalid birthday for person ${n}`,
    notObject: 'Settings are not an object',
    wrongVersion: 'Wrong settings version',
    startDate: 'Invalid start date',
    twoPeople: 'Exactly 2 people are required',
    countMode: 'Invalid day-counting mode',
    themeColor: 'Invalid theme color',
    noMigration: ({ v }) => `Don't know how to upgrade from version ${v}`,
    txAborted: 'The IndexedDB transaction was aborted',
    noIdb: "This browser doesn't support IndexedDB",
    idbBlocked: 'IndexedDB is blocked by another tab',
    badPhotoKey: ({ key }) => `Invalid photo key: ${key}`,
  },
  vi: {
    field: ({ field }) => `Trường ${field} không hợp lệ`,
    personMissing: ({ n }) => `Thiếu thông tin người ${n}`,
    personName: ({ n }) => `Tên người ${n} không hợp lệ`,
    personBirthday: ({ n }) => `Sinh nhật người ${n} không hợp lệ`,
    notObject: 'Cài đặt không phải đối tượng',
    wrongVersion: 'Sai phiên bản cài đặt',
    startDate: 'Ngày bắt đầu không hợp lệ',
    twoPeople: 'Cần đúng 2 người',
    countMode: 'Chế độ đếm ngày không hợp lệ',
    themeColor: 'Màu chủ đề không hợp lệ',
    noMigration: ({ v }) => `Không biết nâng cấp từ phiên bản ${v}`,
    txAborted: 'Giao dịch IndexedDB bị hủy',
    noIdb: 'Trình duyệt không hỗ trợ IndexedDB',
    idbBlocked: 'IndexedDB đang bị chặn bởi tab khác',
    badPhotoKey: ({ key }) => `Khóa ảnh không hợp lệ: ${key}`,
  },
});

export const SCHEMA_VERSION = 1;
export const SETTINGS_KEY = 'dny.settings';

export const DB_NAME = 'dem-ngay-yeu';
const DB_VERSION = 1;
const PHOTO_STORE = 'photos';

/** Photos the app stores: the two avatars and the background. */
export const PHOTO_KEYS = Object.freeze(['avatar1', 'avatar2', 'background']);
export const PHOTO_MIMES = Object.freeze(['image/jpeg', 'image/png', 'image/webp']);

/** NOT FINAL: primary color. Provisional value (same as in index.html and the manifest). */
export const DEFAULT_THEME_COLOR = '#e8577a';

/** Fields that belong to this device only; NOT included in the backup file. */
export const DEVICE_FIELDS = Object.freeze(['createdAt', 'lastBackupAt', 'reminderDismissedAt']);

const MAX_NAME_LENGTH = 40;

export class SettingsError extends Error {
  constructor(message) {
    super(message);
    this.name = 'SettingsError';
  }
}

export function defaultSettings() {
  return {
    schemaVersion: SCHEMA_VERSION,
    startDate: null,
    people: [
      { name: '', birthday: '' },
      { name: '', birthday: '' },
    ],
    countMode: DEFAULT_COUNT_MODE,
    themeColor: DEFAULT_THEME_COLOR,
    createdAt: null,
    lastBackupAt: null,
    reminderDismissedAt: null,
  };
}

function fail(message) {
  throw new SettingsError(message);
}

function checkTimestamp(value, field) {
  if (value === null) return null;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    fail(t('field', { field }));
  }
  return value;
}

function checkPerson(p, index) {
  if (!p || typeof p !== 'object') fail(t('personMissing', { n: index + 1 }));
  if (typeof p.name !== 'string' || p.name.length > MAX_NAME_LENGTH) {
    fail(t('personName', { n: index + 1 }));
  }
  if (typeof p.birthday !== 'string' || (p.birthday !== '' && !isValidDateKey(p.birthday))) {
    fail(t('personBirthday', { n: index + 1 }));
  }
  return { name: p.name, birthday: p.birthday };
}

/**
 * Strictly validate a settings object (current version only) and return the normalized copy.
 * Throws SettingsError when invalid. Unknown fields are dropped. Device fields (DEVICE_FIELDS) are optional.
 */
export function parseSettings(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) fail(t('notObject'));
  if (raw.schemaVersion !== SCHEMA_VERSION) fail(t('wrongVersion'));
  if (raw.startDate !== null && !(typeof raw.startDate === 'string' && isValidDateKey(raw.startDate))) {
    fail(t('startDate'));
  }
  if (!Array.isArray(raw.people) || raw.people.length !== 2) fail(t('twoPeople'));
  if (!Object.values(COUNT_MODES).includes(raw.countMode)) fail(t('countMode'));
  if (typeof raw.themeColor !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(raw.themeColor)) {
    fail(t('themeColor'));
  }
  const out = {
    schemaVersion: SCHEMA_VERSION,
    startDate: raw.startDate,
    people: raw.people.map(checkPerson),
    countMode: raw.countMode,
    themeColor: raw.themeColor.toLowerCase(),
  };
  for (const field of DEVICE_FIELDS) out[field] = checkTimestamp(raw[field] ?? null, field);
  return out;
}

/**
 * Upgrade settings from an older version to the current one. Each entry: n -> function turning n into n+1.
 * Only version 1 exists so the table is empty; add a function here when the schema changes.
 */
const MIGRATIONS = {};

function migrate(raw) {
  let cur = raw;
  while (cur.schemaVersion < SCHEMA_VERSION) {
    const step = MIGRATIONS[cur.schemaVersion];
    if (!step) fail(t('noMigration', { v: cur.schemaVersion }));
    cur = step(cur);
  }
  return cur;
}

function defaultStorage() {
  return globalThis.localStorage;
}

/**
 * Read settings. If missing, corrupt or from a newer app version, return the defaults
 * (nothing is overwritten until the user saves).
 */
export function loadSettings(storage = defaultStorage()) {
  let text = null;
  try {
    text = storage.getItem(SETTINGS_KEY);
  } catch {
    return defaultSettings();
  }
  if (text === null) return defaultSettings();
  try {
    const raw = JSON.parse(text);
    if (raw && typeof raw === 'object' && Number.isInteger(raw.schemaVersion)) {
      return parseSettings(migrate(raw));
    }
  } catch {
    // fall through to the defaults
  }
  return defaultSettings();
}

/** Save validated settings. Throws if localStorage is full or blocked. */
export function saveSettings(settings, storage = defaultStorage()) {
  const clean = parseSettings(settings);
  storage.setItem(SETTINGS_KEY, JSON.stringify(clean));
  return clean;
}

/** Settings without the device-only fields: the part that goes into the backup file. */
export function portableSettings(settings) {
  const copy = { ...parseSettings(settings) };
  for (const field of DEVICE_FIELDS) delete copy[field];
  return copy;
}

// ---------------------------------------------------------------------------
// IndexedDB: photos
// ---------------------------------------------------------------------------

function promisify(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error(t('txAborted')));
  });
}

/** Open (or create) the photo database. `factory` defaults to the browser's indexedDB. */
export function openPhotoDb(name = DB_NAME, factory = globalThis.indexedDB) {
  if (!factory) return Promise.reject(new Error(t('noIdb')));
  return new Promise((resolve, reject) => {
    const req = factory.open(name, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(PHOTO_STORE)) {
        db.createObjectStore(PHOTO_STORE, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error(t('idbBlocked')));
  });
}

/** Canonical photo record: keeps only 5 fields so export → import round-trips identically. */
function cleanPhoto(p) {
  return { key: p.key, mime: p.mime, width: p.width, height: p.height, base64: p.base64 };
}

export async function putPhoto(db, photo) {
  if (!PHOTO_KEYS.includes(photo.key)) throw new Error(t('badPhotoKey', { key: photo.key }));
  const tx = db.transaction(PHOTO_STORE, 'readwrite');
  tx.objectStore(PHOTO_STORE).put(cleanPhoto(photo));
  await txDone(tx);
}

export async function getPhoto(db, key) {
  const tx = db.transaction(PHOTO_STORE, 'readonly');
  const rec = await promisify(tx.objectStore(PHOTO_STORE).get(key));
  return rec ? cleanPhoto(rec) : null;
}

export async function deletePhoto(db, key) {
  const tx = db.transaction(PHOTO_STORE, 'readwrite');
  tx.objectStore(PHOTO_STORE).delete(key);
  await txDone(tx);
}

/** All photos, in PHOTO_KEYS order. */
export async function getAllPhotos(db) {
  const tx = db.transaction(PHOTO_STORE, 'readonly');
  const all = await promisify(tx.objectStore(PHOTO_STORE).getAll());
  return all
    .filter((p) => PHOTO_KEYS.includes(p.key))
    .map(cleanPhoto)
    .sort((a, b) => PHOTO_KEYS.indexOf(a.key) - PHOTO_KEYS.indexOf(b.key));
}

/** Replace all photos in ONE transaction: either everything is written or nothing changes. */
export async function replaceAllPhotos(db, photos) {
  const tx = db.transaction(PHOTO_STORE, 'readwrite');
  const store = tx.objectStore(PHOTO_STORE);
  store.clear();
  for (const p of photos) store.put(cleanPhoto(p));
  await txDone(tx);
}

/** Data URL string used to display a photo. */
export function photoToDataUrl(photo) {
  return `data:${photo.mime};base64,${photo.base64}`;
}
