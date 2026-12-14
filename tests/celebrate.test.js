// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { specialIcon, todayCelebrations } from '../src/celebrate.js';
import { CURVES, FIREWORK_THEMES, canShowFireworks, launchFireworks } from '../src/fireworks.js';

const at = (y, m, d) => new Date(y, m - 1, d, 9, 30, 0);
const titles = (items) => items.map((i) => i.title);

describe('todayCelebrations: đúng ngày kỷ niệm, sinh nhật và ngày lễ', () => {
  it('đúng ngày tròn 100 ngày (theo từng cách đếm)', () => {
    // 1/1/2025 + 100 ngày = 11/4 (đếm từ 0); đếm từ 1 thì sớm hơn một ngày.
    expect(titles(todayCelebrations({ startDate: '2025-01-01', countMode: 'day0' }, at(2025, 4, 11)))).toEqual([
      'Hôm nay tròn 100 ngày yêu nhau!',
    ]);
    expect(todayCelebrations({ startDate: '2025-01-01', countMode: 'day0' }, at(2025, 4, 10))).toEqual([]);
    expect(titles(todayCelebrations({ startDate: '2025-01-01', countMode: 'day1' }, at(2025, 4, 10)))).toEqual([
      'Hôm nay tròn 100 ngày yêu nhau!',
    ]);
  });

  it('kỷ niệm tròn năm; đếm từ 0 thì 365 ngày trùng 1 năm nên chúc cả hai', () => {
    const day0 = todayCelebrations({ startDate: '2024-03-10', countMode: 'day0' }, at(2025, 3, 10));
    expect(titles(day0)).toEqual(['Hôm nay tròn 365 ngày yêu nhau!', 'Kỷ niệm 1 năm yêu nhau!']);
    expect(day0.map((i) => i.kind)).toEqual(['milestone', 'anniversary']);
    const day1 = todayCelebrations({ startDate: '2024-03-10', countMode: 'day1' }, at(2025, 3, 10));
    expect(titles(day1)).toEqual(['Kỷ niệm 1 năm yêu nhau!']);
    expect(titles(todayCelebrations({ startDate: '2020-06-01', countMode: 'day1' }, at(2026, 6, 1)))).toEqual([
      'Kỷ niệm 6 năm yêu nhau!',
    ]);
  });

  it('sinh nhật: có năm sinh thì kèm tuổi, không có tên vẫn chúc được', () => {
    const items = todayCelebrations(
      {
        startDate: '2025-01-01',
        countMode: 'day1',
        birthdays: [
          { id: 'birthday1', name: 'An', date: '1999-05-20' },
          { id: 'birthday2', name: '', date: '2001-05-20' },
        ],
      },
      at(2025, 5, 20),
    );
    expect(items).toEqual([
      { kind: 'birthday', theme: 'birthday', icon: '🎂', title: 'Chúc mừng sinh nhật An!', sub: 'Tròn 26 tuổi' },
      { kind: 'birthday', theme: 'birthday', icon: '🎂', title: 'Chúc mừng sinh nhật!', sub: 'Tròn 24 tuổi' },
    ]);
  });

  it('ngày thường hoặc ngày bắt đầu còn ở tương lai: không có gì', () => {
    const s = { startDate: '2025-01-01', countMode: 'day1', birthdays: [{ id: 'birthday1', name: 'An', date: '1999-05-20' }] };
    expect(todayCelebrations(s, at(2025, 2, 13))).toEqual([]);
    expect(todayCelebrations(s, at(2025, 5, 19))).toEqual([]);
    expect(todayCelebrations({ startDate: '2030-01-01', countMode: 'day1' }, at(2026, 12, 14))).toEqual([]);
  });

  it('ngày lễ: Valentine, 8/3, 20/10, Giáng sinh', () => {
    const s = { startDate: '2025-01-01', countMode: 'day1' };
    const one = (y, m, d) => todayCelebrations(s, at(y, m, d)).map(({ theme, icon, title }) => [theme, icon, title]);
    expect(one(2025, 2, 14)).toEqual([['valentine', '💝', 'Chúc mừng Valentine!']]);
    expect(one(2025, 3, 8)).toEqual([['intl-womens-day', '💐', 'Chúc mừng ngày Quốc tế Phụ nữ 8/3!']]);
    expect(one(2025, 10, 20)).toEqual([['vn-womens-day', '🌷', 'Chúc mừng ngày Phụ nữ Việt Nam 20/10!']]);
    expect(one(2025, 12, 25)).toEqual([['christmas', '🎄', 'Giáng sinh an lành!']]);
    // Chưa bắt đầu yêu (ngày bắt đầu ở tương lai) vẫn chúc ngày lễ.
    expect(titles(todayCelebrations({ startDate: '2030-01-01', countMode: 'day1' }, at(2026, 12, 25)))).toEqual(['Giáng sinh an lành!']);
  });

  it('nhiều dịp trùng ngày: mốc yêu nhau trước, rồi sinh nhật, rồi ngày lễ', () => {
    // 6/11/2024 đếm từ 0: + 100 ngày = 14/2/2025, trùng Valentine và sinh nhật Bình.
    const items = todayCelebrations(
      { startDate: '2024-11-06', countMode: 'day0', birthdays: [{ id: 'birthday2', name: 'Bình', date: '2000-02-14' }] },
      at(2025, 2, 14),
    );
    expect(titles(items)).toEqual(['Hôm nay tròn 100 ngày yêu nhau!', 'Chúc mừng sinh nhật Bình!', 'Chúc mừng Valentine!']);
    expect(items.map((i) => i.theme)).toEqual(['love', 'birthday', 'valentine']);
  });

  it('biểu tượng ngày đặc biệt dùng chung cho danh sách', () => {
    expect([specialIcon('valentine'), specialIcon('christmas'), specialIcon('birthday1'), specialIcon('khac')]).toEqual(['💝', '🎄', '🎂', '✨']);
  });

  it('ngày bắt đầu ở tương lai vẫn chúc sinh nhật', () => {
    const s = { startDate: '2030-01-01', countMode: 'day1', birthdays: [{ id: 'birthday1', name: 'An', date: '1999-05-20' }] };
    expect(titles(todayCelebrations(s, at(2026, 5, 20)))).toEqual(['Chúc mừng sinh nhật An!']);
  });
});

describe('pháo hoa theo từng dịp', () => {
  it('mỗi dịp có kiểu pháo hoa riêng, mốc yêu nhau và kỷ niệm năm dùng kiểu tim', () => {
    expect([...FIREWORK_THEMES].sort()).toEqual(['birthday', 'christmas', 'intl-womens-day', 'love', 'valentine', 'vn-womens-day']);
    const s = { startDate: '2024-03-10', countMode: 'day1' };
    expect(todayCelebrations(s, at(2025, 3, 10)).map((i) => i.theme)).toEqual(['love']);
    // Mọi theme mà todayCelebrations trả về đều có kiểu pháo hoa.
    for (const [m, d] of [[2, 14], [3, 8], [10, 20], [12, 25]]) {
      for (const i of todayCelebrations(s, at(2025, m, d))) expect(FIREWORK_THEMES).toContain(i.theme);
    }
  });

  it('đường viền cho kiểu nổ thành hình nằm gọn trong khung -1..1 (ngôi sao, cây thông, hoa, tulip, hai trái tim)', () => {
    for (const [name, make] of Object.entries(CURVES)) {
      const pts = make(40);
      expect(pts, name).toHaveLength(40);
      for (const [x, y] of pts) {
        expect(Math.abs(x), name).toBeLessThanOrEqual(1.25);
        expect(Math.abs(y), name).toBeLessThanOrEqual(1.25);
      }
    }
  });

  it('môi trường không vẽ được canvas thì bỏ qua, không để lại gì trên trang', () => {
    expect(canShowFireworks()).toBe(false); // jsdom không có Path2D
    expect(launchFireworks(document.body, { themes: ['christmas'], lines: ['x'] })).toBeNull();
    expect(document.querySelector('.fireworks')).toBeNull();
  });
});
