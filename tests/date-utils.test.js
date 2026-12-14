import { describe, expect, it } from 'vitest';
import {
  COUNT_MODES,
  DEFAULT_COUNT_MODE,
  LEAP_DAY_RULE,
  LEAP_DAY_RULES,
  addDays,
  countLoveDays,
  dateForDayCount,
  daysBetween,
  elapsedClock,
  formatClock,
  isValidDateKey,
  listMilestones,
  nextAnnualOccurrence,
  nextMilestone,
  nextSpecialDay,
  parseLocalDate,
  toDateKey,
  upcomingSpecialDays,
  yearAnniversaryDate,
  yearsMonthsDays,
} from '../src/date-utils.js';

const { DAY0, DAY1 } = COUNT_MODES;

/** Thời điểm theo giờ địa phương (tháng 1..12). */
const at = (y, m, d, h = 12, mi = 0, s = 0) => new Date(y, m - 1, d, h, mi, s);

describe('môi trường test', () => {
  it('chạy dưới TZ=Asia/Ho_Chi_Minh (UTC+7)', () => {
    expect(process.env.TZ).toBe('Asia/Ho_Chi_Minh');
    expect(new Date(2025, 0, 1).getTimezoneOffset()).toBe(-420);
    expect(new Date(2025, 6, 1).getTimezoneOffset()).toBe(-420);
  });
});

describe('hằng số chưa chốt', () => {
  it('có giá trị tạm hợp lệ', () => {
    expect([DAY0, DAY1]).toContain(DEFAULT_COUNT_MODE);
    expect(Object.values(LEAP_DAY_RULES)).toContain(LEAP_DAY_RULE);
  });

  it('bỏ chế độ thì dùng DEFAULT_COUNT_MODE', () => {
    const now = at(2025, 6, 15);
    expect(countLoveDays('2025-06-01', now)).toBe(countLoveDays('2025-06-01', now, DEFAULT_COUNT_MODE));
  });

  it('chế độ lạ thì báo lỗi', () => {
    expect(() => countLoveDays('2025-06-01', at(2025, 6, 15), 'day2')).toThrow(RangeError);
  });
});

describe('parseLocalDate', () => {
  it('đọc YYYY-MM-DD thành 0h giờ địa phương (không phải UTC)', () => {
    const d = parseLocalDate('2025-06-15');
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()]).toEqual([
      2025, 5, 15, 0, 0,
    ]);
    // new Date('YYYY-MM-DD') bị hiểu là 0h UTC = 7h sáng giờ VN: đúng lý do không dùng nó.
    expect(new Date('2025-06-15').getHours()).toBe(7);
  });

  it('nhận 29/2 năm nhuận, từ chối ngày không tồn tại và sai dạng', () => {
    expect(toDateKey(parseLocalDate('2024-02-29'))).toBe('2024-02-29');
    expect(isValidDateKey('2025-02-29')).toBe(false);
    expect(isValidDateKey('2025-04-31')).toBe(false);
    expect(isValidDateKey('2025-13-01')).toBe(false);
    expect(isValidDateKey('15/06/2025')).toBe(false);
    expect(isValidDateKey('2025-6-5')).toBe(false);
    expect(() => parseLocalDate('2025-02-29')).toThrow(RangeError);
  });

  it('toDateKey dùng ngày địa phương kể cả lúc 0h30 và 6h59', () => {
    expect(toDateKey(at(2025, 1, 1, 0, 30))).toBe('2025-01-01');
    expect(toDateKey(at(2025, 1, 1, 6, 59))).toBe('2025-01-01');
    // 23:30 UTC ngày 31/12 = 6:30 sáng 1/1 giờ VN
    expect(toDateKey(new Date(Date.UTC(2024, 11, 31, 23, 30)))).toBe('2025-01-01');
  });
});

describe('countLoveDays', () => {
  it('hôm nay trùng ngày bắt đầu: ngày 0 -> 0, ngày 1 -> 1, ở mọi giờ', () => {
    for (const [h, mi] of [[0, 0], [0, 30], [6, 59], [7, 0], [23, 59]]) {
      const now = at(2025, 6, 15, h, mi);
      expect(countLoveDays('2025-06-15', now, DAY0)).toBe(0);
      expect(countLoveDays('2025-06-15', now, DAY1)).toBe(1);
    }
  });

  it('0h30 và 6h59 sáng giờ địa phương vẫn tính là ngày mới', () => {
    expect(countLoveDays('2025-06-01', at(2025, 6, 15, 0, 30), DAY0)).toBe(14);
    expect(countLoveDays('2025-06-01', at(2025, 6, 15, 6, 59), DAY0)).toBe(14);
    expect(countLoveDays('2025-06-01', at(2025, 6, 15, 6, 59), DAY1)).toBe(15);
    expect(countLoveDays('2025-06-01', at(2025, 6, 14, 23, 59, 59), DAY0)).toBe(13);
  });

  it('không lệch như cách tính theo UTC', () => {
    // 2025-06-14T23:59Z = 6:59 sáng 15/6 giờ VN
    const now = new Date(Date.UTC(2025, 5, 14, 23, 59));
    const utcNaive = Math.floor((now.getTime() - Date.UTC(2025, 5, 1)) / 86400000);
    expect(utcNaive).toBe(13); // cách sai
    expect(countLoveDays('2025-06-01', now, DAY0)).toBe(14); // cách đúng
  });

  it('năm nhuận và qua năm mới', () => {
    expect(countLoveDays('2024-02-28', at(2024, 3, 1), DAY0)).toBe(2);
    expect(countLoveDays('2023-02-28', at(2023, 3, 1), DAY0)).toBe(1);
    expect(countLoveDays('2024-02-29', at(2024, 3, 1, 0, 30), DAY1)).toBe(2);
    expect(countLoveDays('2024-12-31', at(2025, 1, 1, 0, 30), DAY0)).toBe(1);
    expect(countLoveDays('2024-12-31', at(2025, 1, 1, 0, 30), DAY1)).toBe(2);
    expect(countLoveDays('2020-01-01', at(2025, 1, 1), DAY0)).toBe(1827);
    expect(daysBetween('2024-01-01', '2025-01-01')).toBe(366);
    expect(daysBetween('2025-01-01', '2026-01-01')).toBe(365);
  });

  it('nhận Date làm ngày bắt đầu (bỏ qua giờ)', () => {
    expect(countLoveDays(at(2025, 6, 1, 22, 0), at(2025, 6, 2, 0, 30), DAY0)).toBe(1);
  });

  it('ngày bắt đầu ở tương lai thì trả số âm', () => {
    expect(countLoveDays('2025-06-20', at(2025, 6, 15), DAY0)).toBe(-5);
    expect(countLoveDays('2025-06-20', at(2025, 6, 15), DAY1)).toBe(-5);
  });

  it('addDays theo ngày lịch', () => {
    expect(toDateKey(addDays('2024-02-28', 1))).toBe('2024-02-29');
    expect(toDateKey(addDays('2025-02-28', 1))).toBe('2025-03-01');
    expect(toDateKey(addDays('2025-12-31', 1))).toBe('2026-01-01');
    expect(addDays('2025-12-31', 1).getHours()).toBe(0);
  });
});

describe('yearsMonthsDays', () => {
  const ymd = (start, now, rule) => {
    const r = yearsMonthsDays(start, now, rule);
    return r && [r.years, r.months, r.days];
  };

  it('cùng ngày -> 0-0-0; tương lai -> null', () => {
    expect(ymd('2025-06-15', at(2025, 6, 15, 0, 30))).toEqual([0, 0, 0]);
    expect(ymd('2025-06-16', at(2025, 6, 15))).toBeNull();
  });

  it('bắt đầu 31/1 (cuối tháng)', () => {
    expect(ymd('2025-01-31', at(2025, 2, 27))).toEqual([0, 0, 27]);
    expect(ymd('2025-01-31', at(2025, 2, 28))).toEqual([0, 1, 0]);
    expect(ymd('2025-01-31', at(2025, 3, 1))).toEqual([0, 1, 1]);
    expect(ymd('2025-01-31', at(2025, 3, 30))).toEqual([0, 1, 30]);
    expect(ymd('2025-01-31', at(2025, 3, 31))).toEqual([0, 2, 0]);
    expect(ymd('2025-01-31', at(2025, 4, 29))).toEqual([0, 2, 29]);
    expect(ymd('2025-01-31', at(2025, 4, 30))).toEqual([0, 3, 0]);
    expect(ymd('2024-01-31', at(2024, 2, 29))).toEqual([0, 1, 0]);
  });

  it('bắt đầu 29/2 với quy ước 28/2 và 1/3', () => {
    expect(ymd('2024-02-29', at(2025, 2, 27), LEAP_DAY_RULES.FEB28)).toEqual([0, 11, 29]);
    expect(ymd('2024-02-29', at(2025, 2, 28), LEAP_DAY_RULES.FEB28)).toEqual([1, 0, 0]);
    expect(ymd('2024-02-29', at(2025, 3, 1), LEAP_DAY_RULES.FEB28)).toEqual([1, 0, 1]);
    expect(ymd('2024-02-29', at(2025, 2, 28), LEAP_DAY_RULES.MAR1)).toEqual([0, 11, 30]);
    expect(ymd('2024-02-29', at(2025, 3, 1), LEAP_DAY_RULES.MAR1)).toEqual([1, 0, 0]);
    expect(ymd('2024-02-29', at(2028, 2, 28), LEAP_DAY_RULES.FEB28)).toEqual([3, 11, 30]);
    expect(ymd('2024-02-29', at(2028, 2, 29), LEAP_DAY_RULES.FEB28)).toEqual([4, 0, 0]);
  });

  it('qua năm mới và lúc 0h30', () => {
    expect(ymd('2024-12-31', at(2025, 1, 1, 0, 30))).toEqual([0, 0, 1]);
    expect(ymd('2024-12-31', at(2025, 12, 31, 0, 30))).toEqual([1, 0, 0]);
    expect(ymd('2020-06-15', at(2025, 6, 14, 6, 59))).toEqual([4, 11, 30]);
  });
});

describe('elapsedClock', () => {
  it('giờ:phút:giây theo giờ địa phương lúc 0h30 và 6h59', () => {
    const a = elapsedClock('2025-06-01', at(2025, 6, 15, 0, 30, 5));
    expect(a).toMatchObject({ days: 14, hours: 0, minutes: 30, seconds: 5 });
    expect(formatClock(a)).toBe('00:30:05');
    expect(a.totalSeconds).toBe(14 * 86400 + 30 * 60 + 5);

    const b = elapsedClock('2025-06-01', at(2025, 6, 15, 6, 59, 59));
    expect(formatClock(b)).toBe('06:59:59');
    expect(b.days).toBe(14);
  });

  it('chạy liên tục qua nửa đêm', () => {
    const before = elapsedClock('2025-06-01', at(2025, 6, 14, 23, 59, 59));
    const after = elapsedClock('2025-06-01', at(2025, 6, 15, 0, 0, 0));
    expect(after.totalSeconds - before.totalSeconds).toBe(1);
    expect(formatClock(after)).toBe('00:00:00');
  });
});

describe('mốc kỷ niệm', () => {
  it('mốc N ứng với ngày bộ đếm hiển thị N, theo từng chế độ', () => {
    expect(toDateKey(dateForDayCount('2025-01-01', 100, DAY1))).toBe('2025-04-10');
    expect(toDateKey(dateForDayCount('2025-01-01', 100, DAY0))).toBe('2025-04-11');
    for (const mode of [DAY0, DAY1]) {
      const list = listMilestones('2024-02-29', at(2024, 3, 1), mode);
      for (const m of list) {
        expect(countLoveDays('2024-02-29', at(m.date.getFullYear(), m.date.getMonth() + 1, m.date.getDate(), 0, 30), mode)).toBe(m.dayCount);
        if (m.kind === 'days') expect(m.dayCount).toBe(m.value);
      }
    }
  });

  it('có đủ 100/200/365/500/1000 ngày và ít nhất 10 năm, sắp theo ngày', () => {
    const list = listMilestones('2025-01-01', at(2025, 1, 1), DAY1);
    expect(list.filter((m) => m.kind === 'days').map((m) => m.value)).toEqual([100, 200, 365, 500, 1000]);
    expect(list.filter((m) => m.kind === 'year').map((m) => m.value)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    const keys = list.map((m) => m.dateKey);
    expect([...keys].sort()).toEqual(keys);
  });

  it('kỷ niệm năm của 29/2 theo quy ước', () => {
    expect(toDateKey(yearAnniversaryDate('2024-02-29', 1, LEAP_DAY_RULES.FEB28))).toBe('2025-02-28');
    expect(toDateKey(yearAnniversaryDate('2024-02-29', 1, LEAP_DAY_RULES.MAR1))).toBe('2025-03-01');
    expect(toDateKey(yearAnniversaryDate('2024-02-29', 4, LEAP_DAY_RULES.FEB28))).toBe('2028-02-29');
    expect(toDateKey(yearAnniversaryDate('2024-02-29', 1))).toBe(
      LEAP_DAY_RULE === LEAP_DAY_RULES.FEB28 ? '2025-02-28' : '2025-03-01',
    );
    expect(toDateKey(yearAnniversaryDate('2025-01-31', 1))).toBe('2026-01-31');
  });

  it('hôm nay đúng là mốc -> mốc kế tiếp là hôm nay, còn 0 ngày', () => {
    const today = nextMilestone('2025-01-01', at(2025, 4, 10, 0, 30), DAY1);
    expect(today).toMatchObject({ kind: 'days', value: 100, daysLeft: 0, dateKey: '2025-04-10' });
    const tomorrow = nextMilestone('2025-01-01', at(2025, 4, 11, 6, 59), DAY1);
    expect(tomorrow).toMatchObject({ kind: 'days', value: 200, daysLeft: 99 });
    // chế độ ngày 0: mốc 100 là 11/4
    expect(nextMilestone('2025-01-01', at(2025, 4, 10, 6, 59), DAY0)).toMatchObject({ value: 100, daysLeft: 1 });
  });

  it('365 ngày và 1 năm cùng ngày (chế độ ngày 0)', () => {
    const next = nextMilestone('2025-01-01', at(2026, 1, 1, 0, 30), DAY0);
    expect(next).toMatchObject({ kind: 'days', value: 365, daysLeft: 0 });
    expect(next.sameDay).toHaveLength(1);
    expect(next.sameDay[0]).toMatchObject({ kind: 'year', value: 1, daysLeft: 0 });
  });

  it('đã qua 1000 ngày và hơn 10 năm thì mốc kế tiếp là năm tới', () => {
    const next = nextMilestone('2010-01-01', at(2025, 6, 1), DAY1);
    expect(next).toMatchObject({ kind: 'year', value: 16, dateKey: '2026-01-01', daysLeft: 214 });
  });

  it('kỷ niệm 29/2 rơi vào hôm nay 28/2 năm không nhuận (quy ước 28/2)', () => {
    const next = nextMilestone('2024-02-29', at(2025, 2, 28, 0, 30), DAY1, LEAP_DAY_RULES.FEB28);
    expect(next).toMatchObject({ kind: 'year', value: 1, daysLeft: 0 });
  });
});

describe('ngày đặc biệt', () => {
  it('hôm nay đúng 14/2 -> còn 0 ngày (cả lúc 0h30)', () => {
    expect(nextSpecialDay(at(2025, 2, 14, 0, 30))).toMatchObject({ id: 'valentine', daysLeft: 0, dateKey: '2025-02-14' });
    expect(nextSpecialDay(at(2025, 2, 14, 6, 59))).toMatchObject({ id: 'valentine', daysLeft: 0 });
  });

  it('đủ 4 ngày cố định, lấy lần tới', () => {
    const list = upcomingSpecialDays(at(2025, 2, 15));
    expect(list.map((s) => [s.id, s.dateKey, s.daysLeft])).toEqual([
      ['intl-womens-day', '2025-03-08', 21],
      ['vn-womens-day', '2025-10-20', 247],
      ['christmas', '2025-12-25', 313],
      ['valentine', '2026-02-14', 364],
    ]);
  });

  it('qua năm mới', () => {
    expect(nextSpecialDay(at(2025, 12, 25, 6, 59))).toMatchObject({ id: 'christmas', daysLeft: 0 });
    expect(nextSpecialDay(at(2025, 12, 26, 0, 30))).toMatchObject({ id: 'valentine', dateKey: '2026-02-14', daysLeft: 50 });
  });

  it('sinh nhật 2 người, kể cả hôm nay và tuổi', () => {
    const birthdays = [
      { id: 'a', name: 'An', date: '2000-06-15' },
      { id: 'b', name: 'Bình', date: '12-20' },
      { id: 'c', name: 'Trống', date: '' },
    ];
    const list = upcomingSpecialDays(at(2025, 6, 15, 6, 59), { birthdays });
    expect(list[0]).toMatchObject({ id: 'a', kind: 'birthday', name: 'Sinh nhật An', daysLeft: 0, age: 25 });
    expect(list.find((s) => s.id === 'b')).toMatchObject({ dateKey: '2025-12-20', age: null });
    expect(list.find((s) => s.id === 'c')).toBeUndefined();
    expect(list).toHaveLength(6);
  });

  it('sinh nhật 29/2 theo quy ước', () => {
    const birthdays = [{ id: 'x', name: 'X', date: '1996-02-29' }];
    const pick = (now, rule) =>
      upcomingSpecialDays(now, { birthdays, leapRule: rule }).find((s) => s.id === 'x');
    expect(pick(at(2025, 2, 20), LEAP_DAY_RULES.FEB28)).toMatchObject({ dateKey: '2025-02-28', daysLeft: 8, age: 29 });
    expect(pick(at(2025, 2, 28, 0, 30), LEAP_DAY_RULES.FEB28)).toMatchObject({ dateKey: '2025-02-28', daysLeft: 0 });
    expect(pick(at(2025, 2, 28), LEAP_DAY_RULES.MAR1)).toMatchObject({ dateKey: '2025-03-01', daysLeft: 1 });
    expect(pick(at(2025, 3, 1), LEAP_DAY_RULES.FEB28)).toMatchObject({ dateKey: '2026-02-28' });
    expect(pick(at(2027, 3, 1), LEAP_DAY_RULES.FEB28)).toMatchObject({ dateKey: '2028-02-29', age: 32 });
    expect(pick(at(2024, 2, 29, 6, 59))).toMatchObject({ dateKey: '2024-02-29', daysLeft: 0, age: 28 });
  });

  it('nextAnnualOccurrence từ chối ngày không tồn tại', () => {
    expect(() => nextAnnualOccurrence(2, 30, at(2025, 1, 1))).toThrow(RangeError);
    expect(() => nextAnnualOccurrence(13, 1, at(2025, 1, 1))).toThrow(RangeError);
  });
});
