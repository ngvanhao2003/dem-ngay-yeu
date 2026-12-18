// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { setLanguage } from '../src/i18n.js';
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

/** All of a device's user data, for before/after comparison. */
async function snapshot(storage, db) {
  return { settings: loadSettings(storage), photos: await getAllPhotos(db) };
}

describe('export → import round trip', () => {
  it('exporting then importing into an empty device gives identical results, photos included', async () => {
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

    // re-exporting from device B must give the same data as device A
    const again = JSON.parse((await createBackupFile(dbB, at(2026, 12, 14), storageB)).text);
    const first = JSON.parse(text);
    expect(again).toEqual(first);
  });

  it('the exported file holds only app data: version, settings, base64 photos', async () => {
    const storage = memoryStorage();
    const db = await freshDb();
    await seed(storage, db);
    const { backup, filename } = await createBackupFile(db, at(2026, 12, 14), storage);
    expect(filename).toBe('love-days-backup-2026-12-14.json');
    expect(backup.backupVersion).toBe(BACKUP_VERSION);
    expect(backup.settings.people[0].name).toBe('An');
    expect(backup.settings).not.toHaveProperty('lastBackupAt');
    expect(backup.photos.map((p) => p.key)).toEqual(['avatar1', 'avatar2', 'background']);
    expect(typeof backup.photos[0].base64).toBe('string');
  });

  it('the file name uses the local calendar date (00:30 is still that day)', () => {
    expect(backupFilename(new Date(2026, 0, 5, 0, 30))).toBe('love-days-backup-2026-01-05.json');
  });

  it('importing over a device with data replaces everything with the file data', async () => {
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

describe('corrupt or wrong-version files are rejected and existing data stays intact', () => {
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
    ['not JSON', async () => '{"app": "dem-ngay-yeu", broken', 'not-json'],
    ['empty JSON', async () => '', 'not-json'],
    ['JSON but an array', async () => '[]', 'not-backup'],
    ['file from another app', async () => mutate((o) => { o.app = 'other-app'; }), 'not-backup'],
    ['missing version', async () => mutate((o) => { delete o.backupVersion; }), 'version'],
    ['newer version', async () => mutate((o) => { o.backupVersion = BACKUP_VERSION + 1; }), 'version'],
    ['version is a string', async () => mutate((o) => { o.backupVersion = '1'; }), 'version'],
    ['missing settings', async () => mutate((o) => { delete o.settings; }), 'invalid-settings'],
    ['settings with the wrong schema version', async () => mutate((o) => { o.settings.schemaVersion = 7; }), 'invalid-settings'],
    ['start date that does not exist', async () => mutate((o) => { o.settings.startDate = '2025-02-30'; }), 'invalid-settings'],
    ['bad theme color', async () => mutate((o) => { o.settings.themeColor = 'blue'; }), 'invalid-settings'],
    ['photos is not an array', async () => mutate((o) => { o.photos = {}; }), 'invalid-photo'],
    ['photo with an unknown key', async () => mutate((o) => { o.photos[0].key = 'khac'; }), 'invalid-photo'],
    ['photo with corrupt base64', async () => mutate((o) => { o.photos[0].base64 = '***not-base64***'; }), 'invalid-photo'],
    ['truncated photo', async () => mutate((o) => { o.photos[0].base64 = o.photos[0].base64.slice(0, 7); }), 'invalid-photo'],
    ['photo with a swapped format label', async () => mutate((o) => { o.photos[0].mime = 'image/png'; }), 'invalid-photo'],
    ['photo with a duplicate key', async () => mutate((o) => { o.photos[1].key = o.photos[0].key; }), 'invalid-photo'],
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

  it('a settings write failing midway restores the old photos, nothing is lost', async () => {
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

describe('error messages follow the language', () => {
  afterEach(() => setLanguage('en', { persist: false }));

  it('English by default', () => {
    expect(() => parseBackup('{"app": "other"}')).toThrow("isn't a backup from the Love Days app");
    expect(() => parseBackup('nope')).toThrow(/valid backup file/);
  });

  it('Vietnamese after switching, including the nested settings error', () => {
    setLanguage('vi', { persist: false });
    expect(() => parseBackup('{"app": "other"}')).toThrow('File này không phải file sao lưu của app Love Days.');
    const bad = JSON.stringify({
      app: 'dem-ngay-yeu',
      backupVersion: BACKUP_VERSION,
      exportedAt: new Date().toISOString(),
      settings: { ...sampleSettings(), themeColor: 'blue' },
      photos: [],
    });
    expect(() => parseBackup(bad)).toThrow('Cài đặt trong file bị hỏng: Màu chủ đề không hợp lệ.');
  });
});

describe('periodic backup reminder', () => {
  const start = (extra = {}) => sampleSettings({ createdAt: at(2026, 1, 1).getTime(), ...extra });

  it('the intervals are positive constants', () => {
    expect(BACKUP_REMINDER_INTERVAL_DAYS).toBeGreaterThan(0);
    expect(BACKUP_REMINDER_SNOOZE_DAYS).toBeGreaterThan(0);
  });

  it('no reminder when there is no data yet (no start date set)', () => {
    expect(backupReminderStatus(start({ startDate: null }), at(2027, 1, 1)).due).toBe(false);
  });

  it('never backed up: reminds exactly the interval after first use', () => {
    const s = start();
    const day = (n) => new Date(2026, 0, 1 + n, 8, 0, 0);
    expect(backupReminderStatus(s, day(BACKUP_REMINDER_INTERVAL_DAYS - 1)).due).toBe(false);
    const due = backupReminderStatus(s, day(BACKUP_REMINDER_INTERVAL_DAYS));
    expect(due.due).toBe(true);
    expect(due.neverBackedUp).toBe(true);
  });

  it('counts from the most recent backup, not from first use', () => {
    const s = start({ lastBackupAt: at(2026, 6, 1, 23).getTime() });
    expect(backupReminderStatus(s, new Date(2026, 5, 1 + BACKUP_REMINDER_INTERVAL_DAYS - 1, 1)).due).toBe(false);
    const due = backupReminderStatus(s, new Date(2026, 5, 1 + BACKUP_REMINDER_INTERVAL_DAYS, 0, 5));
    expect(due.due).toBe(true);
    expect(due.daysSinceBackup).toBe(BACKUP_REMINDER_INTERVAL_DAYS);
  });

  it('"later" stays quiet for a while, then reminds again', () => {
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

  it('backing up ends the reminder and clears the "later" state', () => {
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

describe('file adapter', () => {
  it('can be replaced (e.g. by a Capacitor plugin) and rejects an adapter missing functions', async () => {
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
