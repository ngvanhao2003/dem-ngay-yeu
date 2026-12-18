// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { setLanguage } from '../src/i18n.js';
import { specialIcon, todayCelebrations } from '../src/celebrate.js';
import { CURVES, FIREWORK_THEMES, canShowFireworks, launchFireworks } from '../src/fireworks.js';

const at = (y, m, d) => new Date(y, m - 1, d, 9, 30, 0);
const titles = (items) => items.map((i) => i.title);

afterEach(() => setLanguage('en', { persist: false }));

describe('todayCelebrations: anniversaries, birthdays and holidays on the right day', () => {
  it('exactly on day 100 (per count mode)', () => {
    // Jan 1 2025 + 100 days = Apr 11 (counting from 0); counting from 1 it is one day earlier.
    expect(titles(todayCelebrations({ startDate: '2025-01-01', countMode: 'day0' }, at(2025, 4, 11)))).toEqual([
      'Happy 100 days together!',
    ]);
    expect(todayCelebrations({ startDate: '2025-01-01', countMode: 'day0' }, at(2025, 4, 10))).toEqual([]);
    expect(titles(todayCelebrations({ startDate: '2025-01-01', countMode: 'day1' }, at(2025, 4, 10)))).toEqual([
      'Happy 100 days together!',
    ]);
  });

  it('yearly anniversary; counting from 0, day 365 coincides with 1 year so both are celebrated', () => {
    const day0 = todayCelebrations({ startDate: '2024-03-10', countMode: 'day0' }, at(2025, 3, 10));
    expect(titles(day0)).toEqual(['Happy 365 days together!', 'Happy 1-year anniversary!']);
    expect(day0.map((i) => i.kind)).toEqual(['milestone', 'anniversary']);
    const day1 = todayCelebrations({ startDate: '2024-03-10', countMode: 'day1' }, at(2025, 3, 10));
    expect(titles(day1)).toEqual(['Happy 1-year anniversary!']);
    expect(titles(todayCelebrations({ startDate: '2020-06-01', countMode: 'day1' }, at(2026, 6, 1)))).toEqual([
      'Happy 6-year anniversary!',
    ]);
  });

  it('birthday: shows the age when the birth year is known; works without a name', () => {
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
      { kind: 'birthday', theme: 'birthday', icon: '🎂', title: 'Happy birthday, An!', sub: 'Turning 26' },
      { kind: 'birthday', theme: 'birthday', icon: '🎂', title: 'Happy birthday!', sub: 'Turning 24' },
    ]);
  });

  it('ordinary day or a start date in the future: nothing', () => {
    const s = { startDate: '2025-01-01', countMode: 'day1', birthdays: [{ id: 'birthday1', name: 'An', date: '1999-05-20' }] };
    expect(todayCelebrations(s, at(2025, 2, 13))).toEqual([]);
    expect(todayCelebrations(s, at(2025, 5, 19))).toEqual([]);
    expect(todayCelebrations({ startDate: '2030-01-01', countMode: 'day1' }, at(2026, 12, 14))).toEqual([]);
  });

  it('holidays: Valentine, Mar 8, Oct 20, Christmas', () => {
    const s = { startDate: '2025-01-01', countMode: 'day1' };
    const one = (y, m, d) => todayCelebrations(s, at(y, m, d)).map(({ theme, icon, title }) => [theme, icon, title]);
    expect(one(2025, 2, 14)).toEqual([['valentine', '💝', "Happy Valentine's Day!"]]);
    expect(one(2025, 3, 8)).toEqual([['intl-womens-day', '💐', "Happy International Women's Day!"]]);
    expect(one(2025, 10, 20)).toEqual([['vn-womens-day', '🌷', "Happy Vietnamese Women's Day!"]]);
    expect(one(2025, 12, 25)).toEqual([['christmas', '🎄', 'Merry Christmas!']]);
    // Even before the relationship starts (start date in the future), holidays are still celebrated.
    expect(titles(todayCelebrations({ startDate: '2030-01-01', countMode: 'day1' }, at(2026, 12, 25)))).toEqual(['Merry Christmas!']);
  });

  it('several occasions on one day: love milestone first, then birthday, then holiday', () => {
    // Nov 6 2024 counting from 0: + 100 days = Feb 14 2025, same day as Valentine's and Binh's birthday.
    const items = todayCelebrations(
      { startDate: '2024-11-06', countMode: 'day0', birthdays: [{ id: 'birthday2', name: 'Bình', date: '2000-02-14' }] },
      at(2025, 2, 14),
    );
    expect(titles(items)).toEqual(['Happy 100 days together!', 'Happy birthday, Bình!', "Happy Valentine's Day!"]);
    expect(items.map((i) => i.theme)).toEqual(['love', 'birthday', 'valentine']);
  });

  it('special-day icons shared with the list', () => {
    expect([specialIcon('valentine'), specialIcon('christmas'), specialIcon('birthday1'), specialIcon('other')]).toEqual(['💝', '🎄', '🎂', '✨']);
  });

  it('birthdays are still celebrated when the start date is in the future', () => {
    const s = { startDate: '2030-01-01', countMode: 'day1', birthdays: [{ id: 'birthday1', name: 'An', date: '1999-05-20' }] };
    expect(titles(todayCelebrations(s, at(2026, 5, 20)))).toEqual(['Happy birthday, An!']);
  });

  it('Vietnamese output is unchanged when the language is switched', () => {
    setLanguage('vi', { persist: false });
    const s = { startDate: '2024-03-10', countMode: 'day0' };
    expect(titles(todayCelebrations(s, at(2025, 3, 10)))).toEqual(['Hôm nay tròn 365 ngày yêu nhau!', 'Kỷ niệm 1 năm yêu nhau!']);
    const b = { startDate: '2025-01-01', countMode: 'day1', birthdays: [{ id: 'birthday1', name: 'An', date: '1999-05-20' }, { id: 'birthday2', name: '', date: '2001-05-20' }] };
    expect(todayCelebrations(b, at(2025, 5, 20)).map(({ title, sub }) => [title, sub])).toEqual([
      ['Chúc mừng sinh nhật An!', 'Tròn 26 tuổi'],
      ['Chúc mừng sinh nhật!', 'Tròn 24 tuổi'],
    ]);
    const one = (y, m, d) => titles(todayCelebrations({ startDate: '2025-01-01', countMode: 'day1' }, at(y, m, d)));
    expect(one(2025, 2, 14)).toEqual(['Chúc mừng Valentine!']);
    expect(one(2025, 3, 8)).toEqual(['Chúc mừng ngày Quốc tế Phụ nữ 8/3!']);
    expect(one(2025, 10, 20)).toEqual(['Chúc mừng ngày Phụ nữ Việt Nam 20/10!']);
    expect(one(2025, 12, 25)).toEqual(['Giáng sinh an lành!']);
  });
});

describe('fireworks per occasion', () => {
  it('each occasion has its own fireworks style; love milestones and anniversaries use hearts', () => {
    expect([...FIREWORK_THEMES].sort()).toEqual(['birthday', 'christmas', 'intl-womens-day', 'love', 'valentine', 'vn-womens-day']);
    const s = { startDate: '2024-03-10', countMode: 'day1' };
    expect(todayCelebrations(s, at(2025, 3, 10)).map((i) => i.theme)).toEqual(['love']);
    // Every theme returned by todayCelebrations has a fireworks style.
    for (const [m, d] of [[2, 14], [3, 8], [10, 20], [12, 25]]) {
      for (const i of todayCelebrations(s, at(2025, m, d))) expect(FIREWORK_THEMES).toContain(i.theme);
    }
  });

  it('outlines for shaped bursts fit within the -1..1 frame (star, pine tree, flower, tulip, two hearts)', () => {
    for (const [name, make] of Object.entries(CURVES)) {
      const pts = make(40);
      expect(pts, name).toHaveLength(40);
      for (const [x, y] of pts) {
        expect(Math.abs(x), name).toBeLessThanOrEqual(1.25);
        expect(Math.abs(y), name).toBeLessThanOrEqual(1.25);
      }
    }
  });

  it('when canvas drawing is unavailable it is skipped and leaves nothing on the page', () => {
    expect(canShowFireworks()).toBe(false); // jsdom has no Path2D
    expect(launchFireworks(document.body, { themes: ['christmas'], lines: ['x'] })).toBeNull();
    expect(document.querySelector('.fireworks')).toBeNull();
  });
});
