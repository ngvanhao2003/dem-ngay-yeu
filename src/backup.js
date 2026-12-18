/**
 * Back up / restore all data as a single JSON file, and remind the user to back up periodically.
 *
 * File format:
 *   { app, backupVersion, exportedAt, settings, photos: [{ key, mime, width, height, base64 }] }
 * Import: validate everything BEFORE writing anything; write photos in one transaction, then settings,
 * and roll the photos back if saving settings fails — a bad file never destroys existing data.
 * Writing the file out lives in file-adapter.js, not here.
 */
import { daysBetween, toDateKey } from './date-utils.js';
import { translator } from './i18n.js';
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

// Import errors are shown to the user, so they are bilingual.
const t = translator({
  en: {
    notJson: "This isn't a valid backup file (its content couldn't be read).",
    notBackup: "This file isn't a backup from the Love Days app.",
    version: ({ found, supported }) =>
      `This backup has version ${found}; this app can only read version ${supported}.`,
    noExportTime: 'The backup is missing its export time.',
    badSettings: ({ detail }) => `The settings in the file are corrupt: ${detail}.`,
    photoList: 'The photo list in the file is corrupt.',
    duplicate: 'The file contains a duplicate photo.',
    photoBad: ({ n }) => `Photo ${n} is invalid`,
    photoKey: ({ n }) => `Photo ${n}: unknown key`,
    photoMime: ({ key }) => `Photo "${key}": unsupported format`,
    photoSize: ({ key }) => `Photo "${key}": invalid size`,
    photoData: ({ key }) => `Photo "${key}": data is corrupt`,
  },
  vi: {
    notJson: 'File không phải file sao lưu hợp lệ (không đọc được nội dung).',
    notBackup: 'File này không phải file sao lưu của app Love Days.',
    version: ({ found, supported }) =>
      `File sao lưu có phiên bản ${found}, app này chỉ đọc được phiên bản ${supported}.`,
    noExportTime: 'File sao lưu thiếu thời điểm xuất.',
    badSettings: ({ detail }) => `Cài đặt trong file bị hỏng: ${detail}.`,
    photoList: 'Danh sách ảnh trong file bị hỏng.',
    duplicate: 'File có ảnh bị trùng.',
    photoBad: ({ n }) => `Ảnh số ${n} không hợp lệ`,
    photoKey: ({ n }) => `Ảnh số ${n}: khóa lạ`,
    photoMime: ({ key }) => `Ảnh "${key}": định dạng không hỗ trợ`,
    photoSize: ({ key }) => `Ảnh "${key}": kích thước không hợp lệ`,
    photoData: ({ key }) => `Ảnh "${key}": dữ liệu bị hỏng`,
  },
});

export const BACKUP_APP_ID = 'dem-ngay-yeu';
export const BACKUP_VERSION = 1;

/** Remind to back up once this many days have passed since the last backup (or since first use). */
export const BACKUP_REMINDER_INTERVAL_DAYS = 14;
/** After "Later" is pressed, stay quiet for this many days. */
export const BACKUP_REMINDER_SNOOZE_DAYS = 3;

/** Size limit for one photo in an imported file (base64 characters) to avoid huge files. */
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
  return `love-days-backup-${toDateKey(now)}.json`;
}

/** Build the backup object from the settings and the current photos. */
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

/** Read the current settings + photos and return { filename, text } to write to a file. */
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
  if (!p || typeof p !== 'object') bad('invalid-photo', t('photoBad', { n: index + 1 }));
  if (!PHOTO_KEYS.includes(p.key)) bad('invalid-photo', t('photoKey', { n: index + 1 }));
  if (!PHOTO_MIMES.includes(p.mime)) bad('invalid-photo', t('photoMime', { key: p.key }));
  if (!Number.isInteger(p.width) || !Number.isInteger(p.height) || p.width < 1 || p.height < 1) {
    bad('invalid-photo', t('photoSize', { key: p.key }));
  }
  if (
    typeof p.base64 !== 'string' ||
    p.base64.length === 0 ||
    p.base64.length > MAX_PHOTO_BASE64_LENGTH ||
    p.base64.length % 4 !== 0 ||
    !BASE64_RE.test(p.base64)
  ) {
    bad('invalid-photo', t('photoData', { key: p.key }));
  }
  if (!sniffMatchesMime(p.base64, p.mime)) bad('invalid-photo', t('photoData', { key: p.key }));
  return { key: p.key, mime: p.mime, width: p.width, height: p.height, base64: p.base64 };
}

/**
 * Read and validate the backup file contents. Writes nothing.
 * Throws BackupError (code: not-json | not-backup | version | invalid-settings | invalid-photo).
 */
export function parseBackup(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    bad('not-json', t('notJson'));
  }
  if (!data || typeof data !== 'object' || Array.isArray(data) || data.app !== BACKUP_APP_ID) {
    bad('not-backup', t('notBackup'));
  }
  if (data.backupVersion !== BACKUP_VERSION) {
    bad('version', t('version', { found: String(data.backupVersion), supported: BACKUP_VERSION }));
  }
  if (typeof data.exportedAt !== 'string' || Number.isNaN(Date.parse(data.exportedAt))) {
    bad('not-backup', t('noExportTime'));
  }

  let settings;
  try {
    settings = portableSettings(parseSettings(data.settings));
  } catch (err) {
    if (err instanceof SettingsError) bad('invalid-settings', t('badSettings', { detail: err.message }));
    throw err;
  }

  if (!Array.isArray(data.photos)) bad('invalid-photo', t('photoList'));
  const photos = data.photos.map(checkPhoto);
  const keys = photos.map((p) => p.key);
  if (new Set(keys).size !== keys.length) bad('invalid-photo', t('duplicate'));
  photos.sort((a, b) => PHOTO_KEYS.indexOf(a.key) - PHOTO_KEYS.indexOf(b.key));

  return { exportedAt: data.exportedAt, settings, photos };
}

/**
 * Write the validated data over the existing data.
 * Order: (1) snapshot the old photos, (2) replace photos in one transaction, (3) save settings;
 * if (3) fails, restore the old photos. The device keeps its old createdAt and counts as just backed up.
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

/** Record the "just backed up" mark in this device's settings. */
export function markBackedUp(now, storage) {
  const settings = loadSettings(storage);
  return saveSettings(
    { ...settings, lastBackupAt: now.getTime(), reminderDismissedAt: null },
    storage,
  );
}

/** Record the reminder's "later" mark. */
export function snoozeReminder(now, storage) {
  const settings = loadSettings(storage);
  return saveSettings({ ...settings, reminderDismissedAt: now.getTime() }, storage);
}

/** Calendar days (local time) from a timestamp to today. */
function daysSince(timestamp, now) {
  return daysBetween(new Date(timestamp), now);
}

/**
 * Whether to remind the user to back up.
 * Only reminds once there is data (a start date). Reference point = the last backup, or, if never
 * backed up, the moment of first use. Reminds when more than BACKUP_REMINDER_INTERVAL_DAYS days have
 * passed and the reminder is not snoozed ("later").
 * Returns { due, daysSinceBackup (null if never backed up), neverBackedUp, sinceReference }
 * (sinceReference = days from the reference point to today).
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
