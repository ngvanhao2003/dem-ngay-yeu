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
    [...root.querySelectorAll('.tab')].find((b) => b.textContent.trim().endsWith(label)); // tab có biểu tượng phía trước
  if (!el) throw new Error(`Không thấy nút "${label}"`);
  el.click();
};

describe('giao diện', () => {
  it('lần đầu mở: hiện màn thiết lập; lưu xong sang trang chính với số ngày đúng', async () => {
    const { root, storage } = await boot();
    expect(text(root, 'h1')).toBe('Chào mừng!');
    expect(root.querySelector('.tabs')).toBeNull();
    const date = root.querySelector('input[name="startDate"]');
    date.value = '2025-01-01';
    date.dispatchEvent(new Event('change'));
    const names = root.querySelectorAll('input[type="text"]');
    names[0].value = 'An';
    names[0].dispatchEvent(new Event('input'));
    root.querySelector('form').dispatchEvent(new Event('submit', { cancelable: true }));
    await flush();
    expect(text(root, '.count-num')).toBe('10'); // 1/1 -> 10/1, chế độ mặc định 'ngày 1'
    expect(loadSettings(storage).startDate).toBe('2025-01-01');
    expect(loadSettings(storage).people[0].name).toBe('An');
    expect(loadSettings(storage).createdAt).not.toBeNull();
  });

  it('ngày bắt đầu bỏ trống thì báo lỗi và không lưu', async () => {
    const { root, storage } = await boot();
    root.querySelector('form').dispatchEvent(new Event('submit', { cancelable: true }));
    await flush();
    expect(text(root, '.error')).toMatch(/ngày bắt đầu/i);
    expect(storage.dump()).toEqual({});
  });

  it('trang chính: số ngày, năm–tháng–ngày, đồng hồ và mốc kế tiếp', async () => {
    const { root } = await boot({ settings: sampleSettings({ startDate: '2024-01-31', countMode: 'day0' }), now: new Date(2025, 2, 1, 14, 5, 33) });
    expect(text(root, '.count-num')).toBe('395');
    expect(text(root, '.ymd')).toBe('1 năm 1 tháng 1 ngày');
    expect(text(root, '.clock')).toBe('14:05:33');
    expect(text(root, '.card.next .next-title')).toBe('500 ngày');
  });

  it('đồng hồ chạy theo từng tick và tự đổi số ngày khi qua 0h giờ địa phương', async () => {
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

  it('app quay lại sau lúc bị ẩn (visibilitychange) thì cập nhật số ngày', async () => {
    const { root, clock } = await boot({ settings: sampleSettings({ startDate: '2025-01-01', countMode: 'day0' }), now: new Date(2025, 0, 10, 22, 0, 0) });
    expect(text(root, '.count-num')).toBe('9');
    clock.now = new Date(2025, 0, 12, 6, 30, 0); // ngủ qua 2 đêm
    document.dispatchEvent(new Event('visibilitychange'));
    expect(text(root, '.count-num')).toBe('11');
    expect(text(root, '.clock')).toBe('06:30:00');
  });

  it('danh sách mốc: đếm ngược mốc kế tiếp và ngày đặc biệt có sinh nhật', async () => {
    const { root } = await boot({ settings: sampleSettings({ startDate: '2025-01-01', countMode: 'day1' }) });
    click(root, 'Mốc');
    expect(text(root, '.card.next .next-title')).toBe('100 ngày');
    expect(text(root, '.card.next .next-left')).toBe('Còn 90 ngày'); // 10/1 là ngày 10 -> ngày 100 là 10/4
    const special = text(root, '.screen.list');
    expect(special).toContain('Lễ Tình nhân');
    expect(special).toContain('Giáng sinh');
    expect(special).toContain('Sinh nhật An');
    expect(special).toContain('tròn 26 tuổi');
  });

  it('cài đặt: đổi chế độ ngày 0/ngày 1 và màu chủ đề được lưu lại', async () => {
    const { root, storage } = await boot({ settings: sampleSettings({ startDate: '2025-01-01', countMode: 'day1' }) });
    click(root, 'Cài đặt');
    root.querySelector('input[value="day0"]').click();
    expect(loadSettings(storage).countMode).toBe('day0');
    root.querySelector('.swatch[aria-label="Tím"]').click();
    expect(loadSettings(storage).themeColor).toBe('#8a5cc2');
    expect(root.style.getPropertyValue('--color-primary')).toBe('#8a5cc2');
    // Nền trang và dải thanh trạng thái nằm ngoài .app nên <html> cũng phải nhận màu mới.
    expect(document.documentElement.style.getPropertyValue('--color-primary')).toBe('#8a5cc2');
    click(root, 'Trang chính');
    expect(text(root, '.count-num')).toBe('9');
  });

  it('nhắc sao lưu hiện ở trang chính khi quá hạn; sao lưu xong thì biến mất', async () => {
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
    click(root, 'Sao lưu ngay');
    await flush(); await flush(); await flush();
    expect(saved).toHaveLength(1);
    expect(saved[0].filename).toBe('dem-ngay-yeu-sao-luu-2025-01-10.json');
    expect(JSON.parse(saved[0].text).settings.startDate).toBe('2025-01-01');
    expect(loadSettings(storage).lastBackupAt).not.toBeNull();
    expect(root.querySelector('.banner')).toBeNull();
  });

  it('hủy chia sẻ file thì không tính là đã sao lưu', async () => {
    const { root, storage } = await boot({
      settings: sampleSettings({ startDate: '2025-01-01', createdAt: new Date(2024, 11, 1).getTime() }),
    });
    setFileAdapter({ saveTextFile: async () => ({ saved: false, method: 'share' }), pickTextFile: async () => null });
    click(root, 'Sao lưu ngay');
    await flush(); await flush(); await flush();
    expect(loadSettings(storage).lastBackupAt).toBeNull();
    expect(root.querySelector('.banner')).not.toBeNull();
  });

  it('khôi phục: file hỏng bị từ chối, dữ liệu cũ còn nguyên', async () => {
    const { root, storage, db } = await boot({ settings: sampleSettings({ startDate: '2025-01-01' }) });
    await putPhoto(db, fakeJpeg('avatar1', 5));
    setFileAdapter({ saveTextFile: async () => ({ saved: true }), pickTextFile: async () => ({ name: 'x.json', text: '{hỏng' }) });
    click(root, 'Cài đặt');
    click(root, 'Khôi phục từ file');
    await flush(); await flush();
    expect(text(root, '.dialog')).toContain('Dữ liệu hiện tại trên máy vẫn được giữ nguyên');
    click(root, 'Đã hiểu');
    expect(loadSettings(storage).startDate).toBe('2025-01-01');
    expect(await getAllPhotos(db)).toHaveLength(1);
  });

  it('khôi phục: file tốt thì hỏi xác nhận rồi mới ghi đè; hủy thì giữ nguyên', async () => {
    const otherStorage = memoryStorage();
    const otherDb = await freshDb();
    saveSettings(sampleSettings({ startDate: '2020-05-05' }), otherStorage);
    await putPhoto(otherDb, fakeJpeg('avatar2', 7));
    const { text: file } = await createBackupFile(otherDb, new Date(2025, 0, 1), otherStorage);

    const { root, storage, db } = await boot({ settings: sampleSettings({ startDate: '2025-01-01' }) });
    setFileAdapter({ saveTextFile: async () => ({ saved: true }), pickTextFile: async () => ({ name: 'x.json', text: file }) });
    click(root, 'Cài đặt');

    click(root, 'Khôi phục từ file');
    await flush(); await flush();
    expect(text(root, '.dialog')).toContain('GHI ĐÈ');
    click(root, 'Hủy');
    await flush();
    expect(loadSettings(storage).startDate).toBe('2025-01-01');

    click(root, 'Khôi phục từ file');
    await flush(); await flush();
    click(root, 'Ghi đè');
    await flush(); await flush(); await flush();
    expect(loadSettings(storage).startDate).toBe('2020-05-05');
    expect((await getAllPhotos(db)).map((p) => p.key)).toEqual(['avatar2']);
    expect(text(root, '.count-num')).toBeTruthy();
  });

  it('đúng ngày sinh nhật: trang chính hiện lời chúc; ngày thường thì không', async () => {
    const { root, clock } = await boot({ settings: sampleSettings({ startDate: '2025-01-01' }), now: new Date(2025, 4, 20, 8, 0, 0) });
    const banner = root.querySelector('.celebrate');
    expect(banner).not.toBeNull();
    expect(banner.textContent).toContain('Chúc mừng sinh nhật An!');
    expect(banner.textContent).toContain('Tròn 26 tuổi');
    clock.now = new Date(2025, 4, 21, 0, 0, 1);
    app.tick();
    expect(root.querySelector('.celebrate')).toBeNull();
  });

  it('đúng ngày tròn 100 ngày: có lời chúc ở trang chính, mốc kế tiếp báo "Chính là hôm nay!"', async () => {
    const { root } = await boot({
      settings: sampleSettings({ startDate: '2025-01-01', countMode: 'day0' }),
      now: new Date(2025, 3, 11, 20, 0, 0),
    });
    expect(text(root, '.celebrate strong')).toBe('Hôm nay tròn 100 ngày yêu nhau!');
    expect(text(root, '.next-left')).toBe('Chính là hôm nay!');
  });

  it('đúng Giáng sinh: trang chính có lời chúc ngày lễ', async () => {
    const { root } = await boot({ settings: sampleSettings({ startDate: '2025-01-01' }), now: new Date(2025, 11, 25, 9, 0, 0) });
    expect(text(root, '.celebrate strong')).toBe('Giáng sinh an lành!');
    expect(text(root, '.celebrate-icon')).toBe('🎄');
    expect(root.querySelector('.celebrate').classList.contains('theme-christmas')).toBe(true);
  });

  it('tên người dùng nhập không bị hiểu là HTML', async () => {
    const { root } = await boot({
      settings: sampleSettings({ startDate: '2025-01-01', people: [{ name: '<img src=x onerror=alert(1)>', birthday: '' }, { name: 'B', birthday: '' }] }),
    });
    expect(root.querySelector('.person img[src="x"]')).toBeNull();
    expect(root.querySelector('.couple').textContent).toContain('<img src=x onerror=alert(1)>');
  });
});
