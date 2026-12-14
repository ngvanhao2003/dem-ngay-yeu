// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import {
  BACKUP_REMINDER_INTERVAL_DAYS,
  BACKUP_REMINDER_SNOOZE_DAYS,
  BACKUP_VERSION,
  BackupError,
  backupFilename,
  backupReminderStatus,
  createBackupFile,
  markBackedUp,
  parseBackup,
  restoreBackup,
  snoozeReminder,
} from '../src/backup.js';
import { getFileAdapter, setFileAdapter } from '../src/file-adapter.js';
import { getAllPhotos, loadSettings, putPhoto, saveSettings } from '../src/storage.js';
import { fakeJpeg, freshDb, memoryStorage, sampleSettings } from './helpers.js';

const at = (y, m, d, h = 12) => new Date(y, m - 1, d, h, 0, 0);

async function seed(storage, db, settings = sampleSettings()) {
  saveSettings(settings, storage);
  await putPhoto(db, fakeJpeg('avatar1', 1));
  await putPhoto(db, fakeJpeg('avatar2', 2));
  await putPhoto(db, fakeJpeg('background', 3));
}

/** Toàn bộ dữ liệu người dùng của một máy, để so sánh trước/sau. */
async function snapshot(storage, db) {
  return { settings: loadSettings(storage), photos: await getAllPhotos(db) };
}

describe('vòng xuất → nhập', () => {
  it('xuất ra file rồi nhập vào máy trống cho kết quả giống hệt, kể cả ảnh', async () => {
    const storageA = memoryStorage();
    const dbA = await freshDb();
    await seed(storageA, dbA);
    const { text } = await createBackupFile(dbA, at(2026, 12, 14), storageA);

    const storageB = memoryStorage();
    const dbB = await freshDb();
    const restored = await restoreBackup(dbB, parseBackup(text), at(2026, 12, 15), storageB);

    const a = await snapshot(storageA, dbA);
    const b = await snapshot(storageB, dbB);
    expect(b.photos).toEqual(a.photos);
    expect(b.photos).toHaveLength(3);
    const { createdAt, lastBackupAt, reminderDismissedAt, ...portableA } = a.settings;
    const { createdAt: c2, lastBackupAt: l2, reminderDismissedAt: r2, ...portableB } = restored;
    expect(portableB).toEqual(portableA);
    expect(lastBackupAt).toBeNull();
    expect(l2).toBe(at(2026, 12, 15).getTime());
    void createdAt; void c2; void r2; void reminderDismissedAt;

    // xuất lại từ máy B phải ra đúng nội dung dữ liệu như máy A
    const again = JSON.parse((await createBackupFile(dbB, at(2026, 12, 14), storageB)).text);
    const first = JSON.parse(text);
    expect(again).toEqual(first);
  });

  it('file xuất chỉ chứa dữ liệu của app: phiên bản, cài đặt, ảnh base64', async () => {
    const storage = memoryStorage();
    const db = await freshDb();
    await seed(storage, db);
    const { backup, filename } = await createBackupFile(db, at(2026, 12, 14), storage);
    expect(filename).toBe('dem-ngay-yeu-sao-luu-2026-12-14.json');
    expect(backup.backupVersion).toBe(BACKUP_VERSION);
    expect(backup.settings.people[0].name).toBe('An');
    expect(backup.settings).not.toHaveProperty('lastBackupAt');
    expect(backup.photos.map((p) => p.key)).toEqual(['avatar1', 'avatar2', 'background']);
    expect(typeof backup.photos[0].base64).toBe('string');
  });

  it('tên file dùng ngày lịch giờ địa phương (00:30 vẫn là ngày hôm đó)', () => {
    expect(backupFilename(new Date(2026, 0, 5, 0, 30))).toBe('dem-ngay-yeu-sao-luu-2026-01-05.json');
  });

  it('nhập đè lên máy đã có dữ liệu thì thay hết bằng dữ liệu trong file', async () => {
    const storageA = memoryStorage();
    const dbA = await freshDb();
    await seed(storageA, dbA);
    const { text } = await createBackupFile(dbA, at(2026, 12, 14), storageA);

    const storageB = memoryStorage();
    const dbB = await freshDb();
    saveSettings(sampleSettings({ startDate: '2010-10-10', themeColor: '#d6334a' }), storageB);
    await putPhoto(dbB, fakeJpeg('avatar1', 9));
    await restoreBackup(dbB, parseBackup(text), at(2026, 12, 15), storageB);
    expect(loadSettings(storageB).startDate).toBe('2024-02-29');
    expect(await getAllPhotos(dbB)).toEqual(await getAllPhotos(dbA));
  });
});

describe('file hỏng hoặc sai phiên bản bị từ chối, dữ liệu cũ còn nguyên', () => {
  async function goodBackupText() {
    const storage = memoryStorage();
    const db = await freshDb();
    await seed(storage, db);
    return (await createBackupFile(db, at(2026, 12, 14), storage)).text;
  }

  const mutate = async (fn) => {
    const obj = JSON.parse(await goodBackupText());
    fn(obj);
    return JSON.stringify(obj);
  };

  const cases = [
    ['không phải JSON', async () => '{"app": "dem-ngay-yeu", hỏng', 'not-json'],
    ['JSON rỗng', async () => '', 'not-json'],
    ['JSON nhưng là mảng', async () => '[]', 'not-backup'],
    ['file của app khác', async () => mutate((o) => { o.app = 'app-khac'; }), 'not-backup'],
    ['thiếu phiên bản', async () => mutate((o) => { delete o.backupVersion; }), 'version'],
    ['phiên bản mới hơn', async () => mutate((o) => { o.backupVersion = BACKUP_VERSION + 1; }), 'version'],
    ['phiên bản là chuỗi', async () => mutate((o) => { o.backupVersion = '1'; }), 'version'],
    ['thiếu cài đặt', async () => mutate((o) => { delete o.settings; }), 'invalid-settings'],
    ['cài đặt sai phiên bản schema', async () => mutate((o) => { o.settings.schemaVersion = 7; }), 'invalid-settings'],
    ['ngày bắt đầu không có thật', async () => mutate((o) => { o.settings.startDate = '2025-02-30'; }), 'invalid-settings'],
    ['màu chủ đề sai', async () => mutate((o) => { o.settings.themeColor = 'xanh'; }), 'invalid-settings'],
    ['ảnh không phải mảng', async () => mutate((o) => { o.photos = {}; }), 'invalid-photo'],
    ['ảnh có khóa lạ', async () => mutate((o) => { o.photos[0].key = 'khac'; }), 'invalid-photo'],
    ['ảnh có base64 hỏng', async () => mutate((o) => { o.photos[0].base64 = '***không-phải-base64***'; }), 'invalid-photo'],
    ['ảnh bị cắt cụt', async () => mutate((o) => { o.photos[0].base64 = o.photos[0].base64.slice(0, 7); }), 'invalid-photo'],
    ['ảnh đổi nhãn định dạng', async () => mutate((o) => { o.photos[0].mime = 'image/png'; }), 'invalid-photo'],
    ['ảnh bị trùng khóa', async () => mutate((o) => { o.photos[1].key = o.photos[0].key; }), 'invalid-photo'],
  ];

  it.each(cases)('%s', async (_name, makeText, code) => {
    const storage = memoryStorage();
    const db = await freshDb();
    await seed(storage, db, sampleSettings({ startDate: '2022-06-06' }));
    const before = await snapshot(storage, db);
    const rawBefore = storage.dump();

    const text = await makeText();
    let error;
    try {
      const parsed = parseBackup(text);
      await restoreBackup(db, parsed, at(2026, 12, 15), storage);
    } catch (err) {
      error = err;
    }
    expect(error).toBeInstanceOf(BackupError);
    expect(error.code).toBe(code);
    expect(await snapshot(storage, db)).toEqual(before);
    expect(storage.dump()).toEqual(rawBefore);
  });

  it('ghi cài đặt lỗi giữa chừng thì ảnh cũ được trả về, không mất gì', async () => {
    const text = await goodBackupText();
    const storage = memoryStorage();
    const db = await freshDb();
    await seed(storage, db, sampleSettings({ startDate: '2022-06-06' }));
    await putPhoto(db, fakeJpeg('avatar1', 42));
    const before = await snapshot(storage, db);
    storage.failWrites = true;
    await expect(restoreBackup(db, parseBackup(text), at(2026, 12, 15), storage)).rejects.toThrow();
    storage.failWrites = false;
    expect(await snapshot(storage, db)).toEqual(before);
  });
});

describe('nhắc sao lưu định kỳ', () => {
  const start = (extra = {}) => sampleSettings({ createdAt: at(2026, 1, 1).getTime(), ...extra });

  it('khoảng thời gian là một hằng số', () => {
    expect(BACKUP_REMINDER_INTERVAL_DAYS).toBeGreaterThan(0);
    expect(BACKUP_REMINDER_SNOOZE_DAYS).toBeGreaterThan(0);
  });

  it('chưa có dữ liệu (chưa đặt ngày bắt đầu) thì không nhắc', () => {
    expect(backupReminderStatus(start({ startDate: null }), at(2027, 1, 1)).due).toBe(false);
  });

  it('chưa từng sao lưu: nhắc sau đúng hằng số ngày kể từ lúc bắt đầu dùng', () => {
    const s = start();
    const day = (n) => new Date(2026, 0, 1 + n, 8, 0, 0);
    expect(backupReminderStatus(s, day(BACKUP_REMINDER_INTERVAL_DAYS - 1)).due).toBe(false);
    const due = backupReminderStatus(s, day(BACKUP_REMINDER_INTERVAL_DAYS));
    expect(due.due).toBe(true);
    expect(due.neverBackedUp).toBe(true);
  });

  it('tính theo mốc sao lưu gần nhất, không theo lúc bắt đầu dùng', () => {
    const s = start({ lastBackupAt: at(2026, 6, 1, 23).getTime() });
    expect(backupReminderStatus(s, new Date(2026, 5, 1 + BACKUP_REMINDER_INTERVAL_DAYS - 1, 1)).due).toBe(false);
    const due = backupReminderStatus(s, new Date(2026, 5, 1 + BACKUP_REMINDER_INTERVAL_DAYS, 0, 5));
    expect(due.due).toBe(true);
    expect(due.daysSinceBackup).toBe(BACKUP_REMINDER_INTERVAL_DAYS);
  });

  it('"để sau" im lặng một thời gian rồi nhắc lại', () => {
    const storage = memoryStorage();
    saveSettings(start(), storage);
    const late = at(2026, 3, 1);
    expect(backupReminderStatus(loadSettings(storage), late).due).toBe(true);
    snoozeReminder(late, storage);
    const s = loadSettings(storage);
    expect(backupReminderStatus(s, late).due).toBe(false);
    const after = new Date(2026, 2, 1 + BACKUP_REMINDER_SNOOZE_DAYS, 9);
    expect(backupReminderStatus(s, after).due).toBe(true);
  });

  it('sao lưu xong thì hết nhắc và xóa trạng thái "để sau"', () => {
    const storage = memoryStorage();
    saveSettings(start({ reminderDismissedAt: 5 }), storage);
    const now = at(2026, 3, 1);
    markBackedUp(now, storage);
    const s = loadSettings(storage);
    expect(s.lastBackupAt).toBe(now.getTime());
    expect(s.reminderDismissedAt).toBeNull();
    expect(backupReminderStatus(s, now).due).toBe(false);
  });
});

describe('adapter ghi file', () => {
  it('có thể thay bằng bản khác (ví dụ plugin Capacitor) và từ chối adapter thiếu hàm', async () => {
    const original = getFileAdapter();
    const saved = [];
    setFileAdapter({
      saveTextFile: async (f) => { saved.push(f); return { saved: true, method: 'test' }; },
      pickTextFile: async () => null,
    });
    const res = await getFileAdapter().saveTextFile({ filename: 'a.json', text: '{}', mime: 'application/json' });
    expect(res.saved).toBe(true);
    expect(saved).toHaveLength(1);
    expect(() => setFileAdapter({})).toThrow(TypeError);
    setFileAdapter(original);
  });
});
