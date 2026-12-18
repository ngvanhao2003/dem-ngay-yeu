// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { mountApp } from '../src/app.js';
import { setFileAdapter, getFileAdapter } from '../src/file-adapter.js';
import { createBackupFile } from '../src/backup.js';
import { getAllPhotos, loadSettings, putPhoto, saveSettings } from '../src/storage.js';
import { fakeJpeg, freshDb, memoryStorage, sampleSettings } from './helpers.js';

const flush = () => new Promise((r) => setTimeout(r, 0));
const originalAdapter = getFileAdapter();
let app;

afterEach(() => {
  app?.destroy();
  app = null;
  document.body.replaceChildren();
  setFileAdapter(originalAdapter);
});

async function boot({ settings, now = new Date(2025, 0, 10, 12, 0, 0) } = {}) {
  const storage = memoryStorage();
  const db = await freshDb();
  if (settings) saveSettings(settings, storage);
  const clock = { now };
  const root = document.createElement('div');
  root.id = 'app';
  document.body.append(root);
  app = await mountApp(root, { storage, db, now: () => clock.now, tickMs: 60_000 });
  return { storage, db, clock, root };
}

const text = (root, sel) => root.querySelector(sel)?.textContent;
const click = (root, label) => {
  const el =
    [...root.querySelectorAll('button, label')].find((b) => b.textContent.trim() === label) ||
    [...root.querySelectorAll('.tab')].find((b) => b.textContent.trim().endsWith(label)); // tabs have an icon in front
  if (!el) throw new Error(`Button not found: "${label}"`);
  el.click();
};

describe('UI', () => {
  it('first launch shows Setup; after saving, Home shows the right day count', async () => {
    const { root, storage } = await boot();
    expect(text(root, 'h1')).toBe('Welcome!');
    expect(root.querySelector('.tabs')).toBeNull();
    const date = root.querySelector('input[name="startDate"]');
    date.value = '2025-01-01';
    date.dispatchEvent(new Event('change'));
    const names = root.querySelectorAll('input[type="text"]');
    names[0].value = 'An';
    names[0].dispatchEvent(new Event('input'));
    root.querySelector('form').dispatchEvent(new Event('submit', { cancelable: true }));
    await flush();
    expect(text(root, '.count-num')).toBe('10'); // Jan 1 -> Jan 10, default mode 'day 1'
    expect(loadSettings(storage).startDate).toBe('2025-01-01');
    expect(loadSettings(storage).people[0].name).toBe('An');
    expect(loadSettings(storage).createdAt).not.toBeNull();
  });

  it('an empty start date shows an error and saves nothing', async () => {
    const { root, storage } = await boot();
    root.querySelector('form').dispatchEvent(new Event('submit', { cancelable: true }));
    await flush();
    expect(text(root, '.error')).toMatch(/start date/i);
    expect(storage.dump()).toEqual({});
  });

  it('Home: day count, years-months-days, clock and next milestone', async () => {
    const { root } = await boot({ settings: sampleSettings({ startDate: '2024-01-31', countMode: 'day0' }), now: new Date(2025, 2, 1, 14, 5, 33) });
    expect(text(root, '.count-num')).toBe('395');
    expect(text(root, '.ymd')).toBe('1 year 1 month 1 day');
    expect(text(root, '.clock')).toBe('14:05:33');
    expect(text(root, '.card.next .next-title')).toBe('500 days');
  });

  it('the clock ticks and the day count rolls over at local midnight', async () => {
    const { root, clock } = await boot({ settings: sampleSettings({ startDate: '2025-01-01', countMode: 'day0' }), now: new Date(2025, 0, 10, 23, 59, 58) });
    expect(text(root, '.count-num')).toBe('9');
    clock.now = new Date(2025, 0, 10, 23, 59, 59);
    app.tick();
    expect(text(root, '.clock')).toBe('23:59:59');
    expect(text(root, '.count-num')).toBe('9');
    clock.now = new Date(2025, 0, 11, 0, 0, 0);
    app.tick();
    expect(text(root, '.count-num')).toBe('10');
    expect(text(root, '.clock')).toBe('00:00:00');
  });

  it('coming back after being hidden (visibilitychange) updates the day count', async () => {
    const { root, clock } = await boot({ settings: sampleSettings({ startDate: '2025-01-01', countMode: 'day0' }), now: new Date(2025, 0, 10, 22, 0, 0) });
    expect(text(root, '.count-num')).toBe('9');
    clock.now = new Date(2025, 0, 12, 6, 30, 0); // slept through two nights
    document.dispatchEvent(new Event('visibilitychange'));
    expect(text(root, '.count-num')).toBe('11');
    expect(text(root, '.clock')).toBe('06:30:00');
  });

  it('Milestones: countdown to the next milestone and special days including birthdays', async () => {
    const { root } = await boot({ settings: sampleSettings({ startDate: '2025-01-01', countMode: 'day1' }) });
    click(root, 'Milestones');
    expect(text(root, '.card.next .next-title')).toBe('100 days');
    expect(text(root, '.card.next .next-left')).toBe('90 days left'); // Jan 10 is day 10 -> day 100 is Apr 10
    const special = text(root, '.screen.list');
    expect(special).toContain("Valentine's Day");
    expect(special).toContain('Christmas');
    expect(special).toContain("An's birthday");
    expect(special).toContain('turning 26');
  });

  it('Settings: day 0/day 1 mode and theme color are saved', async () => {
    const { root, storage } = await boot({ settings: sampleSettings({ startDate: '2025-01-01', countMode: 'day1' }) });
    click(root, 'Settings');
    root.querySelector('input[value="day0"]').click();
    expect(loadSettings(storage).countMode).toBe('day0');
    root.querySelector('.swatch[aria-label="Purple"]').click();
    expect(loadSettings(storage).themeColor).toBe('#8a5cc2');
    expect(root.style.getPropertyValue('--color-primary')).toBe('#8a5cc2');
    // The page background and status-bar strip live outside .app, so <html> must get the new color too.
    expect(document.documentElement.style.getPropertyValue('--color-primary')).toBe('#8a5cc2');
    click(root, 'Home');
    expect(text(root, '.count-num')).toBe('9');
  });

  it('the backup reminder shows on Home when overdue and disappears after a backup', async () => {
    const saved = [];
    const { root, storage } = await boot({
      settings: sampleSettings({ startDate: '2025-01-01', createdAt: new Date(2024, 11, 1).getTime() }),
      now: new Date(2025, 0, 10, 12, 0, 0),
    });
    setFileAdapter({
      saveTextFile: async (f) => { saved.push(f); return { saved: true, method: 'test' }; },
      pickTextFile: async () => null,
    });
    expect(root.querySelector('.banner')).not.toBeNull();
    click(root, 'Back up now');
    await flush(); await flush(); await flush();
    expect(saved).toHaveLength(1);
    expect(saved[0].filename).toBe('love-days-backup-2025-01-10.json');
    expect(JSON.parse(saved[0].text).settings.startDate).toBe('2025-01-01');
    expect(loadSettings(storage).lastBackupAt).not.toBeNull();
    expect(root.querySelector('.banner')).toBeNull();
  });

  it('cancelling the share sheet does not count as a backup', async () => {
    const { root, storage } = await boot({
      settings: sampleSettings({ startDate: '2025-01-01', createdAt: new Date(2024, 11, 1).getTime() }),
    });
    setFileAdapter({ saveTextFile: async () => ({ saved: false, method: 'share' }), pickTextFile: async () => null });
    click(root, 'Back up now');
    await flush(); await flush(); await flush();
    expect(loadSettings(storage).lastBackupAt).toBeNull();
    expect(root.querySelector('.banner')).not.toBeNull();
  });

  it('restore: a broken file is rejected and existing data is kept', async () => {
    const { root, storage, db } = await boot({ settings: sampleSettings({ startDate: '2025-01-01' }) });
    await putPhoto(db, fakeJpeg('avatar1', 5));
    setFileAdapter({ saveTextFile: async () => ({ saved: true }), pickTextFile: async () => ({ name: 'x.json', text: '{broken' }) });
    click(root, 'Settings');
    click(root, 'Restore from a file');
    await flush(); await flush();
    expect(text(root, '.dialog')).toContain('The data currently on this device has not been changed');
    click(root, 'Got it');
    expect(loadSettings(storage).startDate).toBe('2025-01-01');
    expect(await getAllPhotos(db)).toHaveLength(1);
  });

  it('restore: a good file asks for confirmation before overwriting; cancel keeps the data', async () => {
    const otherStorage = memoryStorage();
    const otherDb = await freshDb();
    saveSettings(sampleSettings({ startDate: '2020-05-05' }), otherStorage);
    await putPhoto(otherDb, fakeJpeg('avatar2', 7));
    const { text: file } = await createBackupFile(otherDb, new Date(2025, 0, 1), otherStorage);

    const { root, storage, db } = await boot({ settings: sampleSettings({ startDate: '2025-01-01' }) });
    setFileAdapter({ saveTextFile: async () => ({ saved: true }), pickTextFile: async () => ({ name: 'x.json', text: file }) });
    click(root, 'Settings');

    click(root, 'Restore from a file');
    await flush(); await flush();
    expect(text(root, '.dialog')).toContain('OVERWRITE');
    click(root, 'Cancel');
    await flush();
    expect(loadSettings(storage).startDate).toBe('2025-01-01');

    click(root, 'Restore from a file');
    await flush(); await flush();
    click(root, 'Overwrite');
    await flush(); await flush(); await flush();
    expect(loadSettings(storage).startDate).toBe('2020-05-05');
    expect((await getAllPhotos(db)).map((p) => p.key)).toEqual(['avatar2']);
    expect(text(root, '.count-num')).toBeTruthy();
  });

  it('on a birthday Home shows a greeting; on other days it does not', async () => {
    const { root, clock } = await boot({ settings: sampleSettings({ startDate: '2025-01-01' }), now: new Date(2025, 4, 20, 8, 0, 0) });
    const banner = root.querySelector('.celebrate');
    expect(banner).not.toBeNull();
    expect(banner.textContent).toContain('Happy birthday, An!');
    expect(banner.textContent).toContain('Turning 26');
    clock.now = new Date(2025, 4, 21, 0, 0, 1);
    app.tick();
    expect(root.querySelector('.celebrate')).toBeNull();
  });

  it('on day 100 Home shows a greeting and the next milestone says "It\'s today!"', async () => {
    const { root } = await boot({
      settings: sampleSettings({ startDate: '2025-01-01', countMode: 'day0' }),
      now: new Date(2025, 3, 11, 20, 0, 0),
    });
    expect(text(root, '.celebrate strong')).toBe('Happy 100 days together!');
    expect(text(root, '.next-left')).toBe("It's today!");
  });

  it('on Christmas Home shows the holiday greeting', async () => {
    const { root } = await boot({ settings: sampleSettings({ startDate: '2025-01-01' }), now: new Date(2025, 11, 25, 9, 0, 0) });
    expect(text(root, '.celebrate strong')).toBe('Merry Christmas!');
    expect(text(root, '.celebrate-icon')).toBe('🎄');
    expect(root.querySelector('.celebrate').classList.contains('theme-christmas')).toBe(true);
  });

  it('names typed by the user are never interpreted as HTML', async () => {
    const { root } = await boot({
      settings: sampleSettings({ startDate: '2025-01-01', people: [{ name: '<img src=x onerror=alert(1)>', birthday: '' }, { name: 'B', birthday: '' }] }),
    });
    expect(root.querySelector('.person img[src="x"]')).toBeNull();
    expect(root.querySelector('.couple').textContent).toContain('<img src=x onerror=alert(1)>');
  });
});

describe('language', () => {
  it('follows the device language on first launch (Vietnamese device -> Vietnamese UI)', async () => {
    const storage = memoryStorage();
    const root = document.createElement('div');
    document.body.append(root);
    app = await mountApp(root, { storage, db: await freshDb(), now: () => new Date(2025, 0, 10, 12), tickMs: 60_000, navigator: { language: 'vi-VN' } });
    expect(text(root, 'h1')).toBe('Chào mừng!');
    expect(document.documentElement.lang).toBe('vi');
  });

  it('switching in Settings re-renders everything and remembers the choice', async () => {
    const { root, storage } = await boot({ settings: sampleSettings({ startDate: '2025-01-01', countMode: 'day0' }) });
    click(root, 'Settings');
    click(root, 'Tiếng Việt');
    expect(text(root, 'h1')).toBe('Cài đặt');
    expect(root.querySelector('.lang-btn.active').textContent).toBe('Tiếng Việt');
    expect(storage.getItem('dny.language')).toBe('vi');
    click(root, 'Trang chính');
    expect(text(root, '.caption')).toBe('Chúng mình đã yêu nhau');
    expect(text(root, '.ymd')).toBe('9 ngày');
    click(root, 'Mốc');
    expect(text(root, '.card.next .next-title')).toBe('100 ngày');
    expect(text(root, '.card.next .sub')).toBe('11/04/2025');

    // A later launch with the same storage starts in Vietnamese.
    app.destroy();
    const again = document.createElement('div');
    document.body.append(again);
    app = await mountApp(again, { storage, db: await freshDb(), now: () => new Date(2025, 0, 10, 12), tickMs: 60_000 });
    expect(text(again, '.caption')).toBe('Chúng mình đã yêu nhau');

    click(again, 'Cài đặt');
    click(again, 'English');
    expect(text(again, 'h1')).toBe('Settings');
    expect(storage.getItem('dny.language')).toBe('en');
  });

  it('the Setup screen has its own language switch', async () => {
    const { root } = await boot();
    click(root, 'Tiếng Việt');
    expect(text(root, 'h1')).toBe('Chào mừng!');
    click(root, 'English');
    expect(text(root, 'h1')).toBe('Welcome!');
  });

  it('English dates are written with the month name', async () => {
    const { root } = await boot({ settings: sampleSettings({ startDate: '2025-01-01', countMode: 'day0' }) });
    click(root, 'Milestones');
    expect(text(root, '.card.next .sub')).toBe('11 Apr 2025');
  });
});
