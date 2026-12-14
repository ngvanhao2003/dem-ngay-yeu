/**
 * Sao lưu / khôi phục toàn bộ dữ liệu ra 1 file JSON và nhắc sao lưu định kỳ.
 *
 * Định dạng file:
 *   { app, backupVersion, exportedAt, settings, photos: [{ key, mime, width, height, base64 }] }
 * Nhập lại: kiểm tra toàn bộ TRƯỚC khi ghi bất cứ thứ gì; ghi ảnh trong một giao dịch rồi mới ghi
 * cài đặt, và hoàn tác ảnh nếu ghi cài đặt thất bại — file hỏng không bao giờ làm mất dữ liệu cũ.
 * Phần ghi file ra ngoài nằm ở file-adapter.js, không ở đây.
 */
import { daysBetween, toDateKey } from './date-utils.js';
import {
  PHOTO_KEYS,
  PHOTO_MIMES,
  SettingsError,
  getAllPhotos,
  loadSettings,
  parseSettings,
  portableSettings,
  replaceAllPhotos,
  saveSettings,
} from './storage.js';

export const BACKUP_APP_ID = 'dem-ngay-yeu';
export const BACKUP_VERSION = 1;

/** Nhắc sao lưu khi đã quá số ngày này kể từ lần sao lưu gần nhất (hoặc từ lúc bắt đầu dùng). */
export const BACKUP_REMINDER_INTERVAL_DAYS = 14;
/** Bấm "Để sau" thì tạm im lặng số ngày này. */
export const BACKUP_REMINDER_SNOOZE_DAYS = 3;

/** Giới hạn kích thước 1 ảnh trong file nhập (ký tự base64) để tránh file khổng lồ. */
const MAX_PHOTO_BASE64_LENGTH = 20 * 1024 * 1024;

export class BackupError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'BackupError';
    this.code = code;
  }
}

function bad(code, message) {
  throw new BackupError(code, message);
}

export function backupFilename(now) {
  return `dem-ngay-yeu-sao-luu-${toDateKey(now)}.json`;
}

/** Dựng đối tượng sao lưu từ cài đặt và danh sách ảnh hiện có. */
export function buildBackup(settings, photos, now) {
  return {
    app: BACKUP_APP_ID,
    backupVersion: BACKUP_VERSION,
    exportedAt: now.toISOString(),
    settings: portableSettings(settings),
    photos: photos.map((p) => ({
      key: p.key,
      mime: p.mime,
      width: p.width,
      height: p.height,
      base64: p.base64,
    })),
  };
}

/** Đọc cài đặt + ảnh hiện tại và trả về { filename, text } để ghi ra file. */
export async function createBackupFile(db, now, storage) {
  const settings = loadSettings(storage);
  const photos = await getAllPhotos(db);
  const backup = buildBackup(settings, photos, now);
  return { filename: backupFilename(now), text: JSON.stringify(backup, null, 2), backup };
}

const BASE64_RE = /^[A-Za-z0-9+/]+={0,2}$/;

function sniffMatchesMime(base64, mime) {
  let head;
  try {
    head = atob(base64.slice(0, 16));
  } catch {
    return false;
  }
  if (mime === 'image/jpeg') return head.startsWith('\xff\xd8\xff');
  if (mime === 'image/png') return head.startsWith('\x89PNG');
  if (mime === 'image/webp') return head.startsWith('RIFF') && head.slice(8, 12) === 'WEBP';
  return false;
}

function checkPhoto(p, index) {
  if (!p || typeof p !== 'object') bad('invalid-photo', `Ảnh số ${index + 1} không hợp lệ`);
  if (!PHOTO_KEYS.includes(p.key)) bad('invalid-photo', `Ảnh số ${index + 1}: khóa lạ`);
  if (!PHOTO_MIMES.includes(p.mime)) bad('invalid-photo', `Ảnh "${p.key}": định dạng không hỗ trợ`);
  if (!Number.isInteger(p.width) || !Number.isInteger(p.height) || p.width < 1 || p.height < 1) {
    bad('invalid-photo', `Ảnh "${p.key}": kích thước không hợp lệ`);
  }
  if (
    typeof p.base64 !== 'string' ||
    p.base64.length === 0 ||
    p.base64.length > MAX_PHOTO_BASE64_LENGTH ||
    p.base64.length % 4 !== 0 ||
    !BASE64_RE.test(p.base64)
  ) {
    bad('invalid-photo', `Ảnh "${p.key}": dữ liệu bị hỏng`);
  }
  if (!sniffMatchesMime(p.base64, p.mime)) bad('invalid-photo', `Ảnh "${p.key}": dữ liệu bị hỏng`);
  return { key: p.key, mime: p.mime, width: p.width, height: p.height, base64: p.base64 };
}

/**
 * Đọc và kiểm tra nội dung file sao lưu. Chưa ghi gì cả.
 * Ném BackupError (code: not-json | not-backup | version | invalid-settings | invalid-photo).
 */
export function parseBackup(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    bad('not-json', 'File không phải file sao lưu hợp lệ (không đọc được nội dung).');
  }
  if (!data || typeof data !== 'object' || Array.isArray(data) || data.app !== BACKUP_APP_ID) {
    bad('not-backup', 'File này không phải file sao lưu của app Đếm ngày yêu.');
  }
  if (data.backupVersion !== BACKUP_VERSION) {
    bad(
      'version',
      `File sao lưu có phiên bản ${String(data.backupVersion)}, app này chỉ đọc được phiên bản ${BACKUP_VERSION}.`,
    );
  }
  if (typeof data.exportedAt !== 'string' || Number.isNaN(Date.parse(data.exportedAt))) {
    bad('not-backup', 'File sao lưu thiếu thời điểm xuất.');
  }

  let settings;
  try {
    settings = portableSettings(parseSettings(data.settings));
  } catch (err) {
    if (err instanceof SettingsError) bad('invalid-settings', `Cài đặt trong file bị hỏng: ${err.message}.`);
    throw err;
  }

  if (!Array.isArray(data.photos)) bad('invalid-photo', 'Danh sách ảnh trong file bị hỏng.');
  const photos = data.photos.map(checkPhoto);
  const keys = photos.map((p) => p.key);
  if (new Set(keys).size !== keys.length) bad('invalid-photo', 'File có ảnh bị trùng.');
  photos.sort((a, b) => PHOTO_KEYS.indexOf(a.key) - PHOTO_KEYS.indexOf(b.key));

  return { exportedAt: data.exportedAt, settings, photos };
}

/**
 * Ghi dữ liệu đã kiểm tra đè lên dữ liệu hiện có.
 * Thứ tự: (1) chụp lại ảnh cũ, (2) thay ảnh trong một giao dịch, (3) ghi cài đặt;
 * nếu (3) lỗi thì trả ảnh cũ về. Thiết bị giữ createdAt cũ và coi như vừa sao lưu xong.
 */
export async function restoreBackup(db, parsed, now, storage) {
  const previousPhotos = await getAllPhotos(db);
  const previous = loadSettings(storage);
  await replaceAllPhotos(db, parsed.photos);
  const next = {
    ...parsed.settings,
    createdAt: previous.createdAt ?? now.getTime(),
    lastBackupAt: now.getTime(),
    reminderDismissedAt: null,
  };
  try {
    saveSettings(next, storage);
  } catch (err) {
    await replaceAllPhotos(db, previousPhotos);
    throw err;
  }
  return loadSettings(storage);
}

/** Ghi mốc "vừa sao lưu xong" vào cài đặt của máy. */
export function markBackedUp(now, storage) {
  const settings = loadSettings(storage);
  return saveSettings(
    { ...settings, lastBackupAt: now.getTime(), reminderDismissedAt: null },
    storage,
  );
}

/** Ghi mốc "để sau" của lời nhắc. */
export function snoozeReminder(now, storage) {
  const settings = loadSettings(storage);
  return saveSettings({ ...settings, reminderDismissedAt: now.getTime() }, storage);
}

/** Số ngày lịch (giờ địa phương) từ một mốc thời gian tới hôm nay. */
function daysSince(timestamp, now) {
  return daysBetween(new Date(timestamp), now);
}

/**
 * Có nên nhắc sao lưu không.
 * Chỉ nhắc khi đã có dữ liệu (có ngày bắt đầu). Mốc tính = lần sao lưu gần nhất, nếu chưa từng
 * sao lưu thì tính từ lúc bắt đầu dùng. Nhắc khi đã quá BACKUP_REMINDER_INTERVAL_DAYS ngày và
 * không đang trong thời gian "để sau".
 * Trả về { due, daysSinceBackup (null nếu chưa từng sao lưu), neverBackedUp, sinceReference }
 * (sinceReference = số ngày từ mốc tính tới hôm nay).
 */
export function backupReminderStatus(settings, now) {
  const never = settings.lastBackupAt == null;
  const reference = settings.lastBackupAt ?? settings.createdAt;
  const result = { due: false, daysSinceBackup: null, neverBackedUp: never, sinceReference: null };
  if (!settings.startDate || reference == null) return result;
  const since = daysSince(reference, now);
  result.sinceReference = since;
  result.daysSinceBackup = never ? null : since;
  if (since < BACKUP_REMINDER_INTERVAL_DAYS) return result;
  if (
    settings.reminderDismissedAt != null &&
    daysSince(settings.reminderDismissedAt, now) < BACKUP_REMINDER_SNOOZE_DAYS
  ) {
    return result;
  }
  result.due = true;
  return result;
}
