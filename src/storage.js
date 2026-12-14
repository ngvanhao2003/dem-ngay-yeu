/**
 * Lưu trữ cục bộ:
 * - Cài đặt: localStorage, có số phiên bản schema (SCHEMA_VERSION) và cơ chế nâng cấp (MIGRATIONS).
 * - Ảnh: IndexedDB (đã nén sẵn bởi image.js), mỗi ảnh là { key, mime, width, height, base64 }.
 * Không có máy chủ, không có tài khoản: mọi dữ liệu nằm trên máy.
 */
import { COUNT_MODES, DEFAULT_COUNT_MODE, isValidDateKey } from './date-utils.js';

export const SCHEMA_VERSION = 1;
export const SETTINGS_KEY = 'dny.settings';

export const DB_NAME = 'dem-ngay-yeu';
const DB_VERSION = 1;
const PHOTO_STORE = 'photos';

/** Các ảnh app lưu: ảnh đại diện 2 người và ảnh nền. */
export const PHOTO_KEYS = Object.freeze(['avatar1', 'avatar2', 'background']);
export const PHOTO_MIMES = Object.freeze(['image/jpeg', 'image/png', 'image/webp']);

/** CHƯA CHỐT: màu chủ đạo. Giá trị tạm (cùng giá trị trong index.html và manifest). */
export const DEFAULT_THEME_COLOR = '#e8577a';

/** Trường chỉ thuộc về máy này; KHÔNG đưa vào file sao lưu. */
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
    fail(`Trường ${field} không hợp lệ`);
  }
  return value;
}

function checkPerson(p, index) {
  if (!p || typeof p !== 'object') fail(`Thiếu thông tin người ${index + 1}`);
  if (typeof p.name !== 'string' || p.name.length > MAX_NAME_LENGTH) {
    fail(`Tên người ${index + 1} không hợp lệ`);
  }
  if (typeof p.birthday !== 'string' || (p.birthday !== '' && !isValidDateKey(p.birthday))) {
    fail(`Sinh nhật người ${index + 1} không hợp lệ`);
  }
  return { name: p.name, birthday: p.birthday };
}

/**
 * Kiểm tra nghiêm ngặt một đối tượng cài đặt (đúng phiên bản hiện tại) và trả về bản chuẩn hóa.
 * Ném SettingsError nếu sai. Trường lạ bị bỏ. Trường thuộc máy (DEVICE_FIELDS) là tùy chọn.
 */
export function parseSettings(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) fail('Cài đặt không phải đối tượng');
  if (raw.schemaVersion !== SCHEMA_VERSION) fail('Sai phiên bản cài đặt');
  if (raw.startDate !== null && !(typeof raw.startDate === 'string' && isValidDateKey(raw.startDate))) {
    fail('Ngày bắt đầu không hợp lệ');
  }
  if (!Array.isArray(raw.people) || raw.people.length !== 2) fail('Cần đúng 2 người');
  if (!Object.values(COUNT_MODES).includes(raw.countMode)) fail('Chế độ đếm ngày không hợp lệ');
  if (typeof raw.themeColor !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(raw.themeColor)) {
    fail('Màu chủ đề không hợp lệ');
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
 * Nâng cấp cài đặt từ phiên bản cũ lên phiên bản hiện tại. Mỗi phần tử: n -> hàm đổi n thành n+1.
 * Hiện mới có phiên bản 1 nên bảng trống; khi đổi schema thì thêm hàm vào đây.
 */
const MIGRATIONS = {};

function migrate(raw) {
  let cur = raw;
  while (cur.schemaVersion < SCHEMA_VERSION) {
    const step = MIGRATIONS[cur.schemaVersion];
    if (!step) fail(`Không biết nâng cấp từ phiên bản ${cur.schemaVersion}`);
    cur = step(cur);
  }
  return cur;
}

function defaultStorage() {
  return globalThis.localStorage;
}

/**
 * Đọc cài đặt. Chưa có, hỏng hoặc từ phiên bản mới hơn app thì trả về mặc định
 * (không ghi đè gì cho tới khi người dùng lưu).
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
    // rơi xuống mặc định
  }
  return defaultSettings();
}

/** Ghi cài đặt (đã kiểm tra). Ném lỗi nếu localStorage đầy/bị chặn. */
export function saveSettings(settings, storage = defaultStorage()) {
  const clean = parseSettings(settings);
  storage.setItem(SETTINGS_KEY, JSON.stringify(clean));
  return clean;
}

/** Cài đặt không có các trường thuộc máy: phần đưa vào file sao lưu. */
export function portableSettings(settings) {
  const copy = { ...parseSettings(settings) };
  for (const field of DEVICE_FIELDS) delete copy[field];
  return copy;
}

// ---------------------------------------------------------------------------
// IndexedDB: ảnh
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
    tx.onabort = () => reject(tx.error || new Error('Giao dịch IndexedDB bị hủy'));
  });
}

/** Mở (hoặc tạo) cơ sở dữ liệu ảnh. `factory` mặc định là indexedDB của trình duyệt. */
export function openPhotoDb(name = DB_NAME, factory = globalThis.indexedDB) {
  if (!factory) return Promise.reject(new Error('Trình duyệt không hỗ trợ IndexedDB'));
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
    req.onblocked = () => reject(new Error('IndexedDB đang bị chặn bởi tab khác'));
  });
}

/** Bản ghi ảnh chuẩn: chỉ giữ 5 trường để xuất → nhập cho kết quả giống hệt. */
function cleanPhoto(p) {
  return { key: p.key, mime: p.mime, width: p.width, height: p.height, base64: p.base64 };
}

export async function putPhoto(db, photo) {
  if (!PHOTO_KEYS.includes(photo.key)) throw new Error(`Khóa ảnh không hợp lệ: ${photo.key}`);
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

/** Mọi ảnh, theo thứ tự PHOTO_KEYS. */
export async function getAllPhotos(db) {
  const tx = db.transaction(PHOTO_STORE, 'readonly');
  const all = await promisify(tx.objectStore(PHOTO_STORE).getAll());
  return all
    .filter((p) => PHOTO_KEYS.includes(p.key))
    .map(cleanPhoto)
    .sort((a, b) => PHOTO_KEYS.indexOf(a.key) - PHOTO_KEYS.indexOf(b.key));
}

/** Thay toàn bộ ảnh trong MỘT giao dịch: hoặc ghi hết, hoặc giữ nguyên như cũ. */
export async function replaceAllPhotos(db, photos) {
  const tx = db.transaction(PHOTO_STORE, 'readwrite');
  const store = tx.objectStore(PHOTO_STORE);
  store.clear();
  for (const p of photos) store.put(cleanPhoto(p));
  await txDone(tx);
}

/** Chuỗi data URL để hiển thị ảnh. */
export function photoToDataUrl(photo) {
  return `data:${photo.mime};base64,${photo.base64}`;
}
