import { afterEach, describe, expect, it } from 'vitest';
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
import { setLanguage } from '../src/i18n.js';

const { DAY0, DAY1 } = COUNT_MODES;

afterEach(() => setLanguage('en', { persist: false }));

/** A moment in local time (month 1..12). */
const at = (y, m, d, h = 12, mi = 0, s = 0) => new Date(y, m - 1, d, h, mi, s);

describe('test environment', () => {
  it('runs under TZ=Asia/Ho_Chi_Minh (UTC+7)', () => {
    expect(process.env.TZ).toBe('Asia/Ho_Chi_Minh');
    expect(new Date(2025, 0, 1).getTimezoneOffset()).toBe(-420);
    expect(new Date(2025, 6, 1).getTimezoneOffset()).toBe(-420);
  });
});

describe('provisional constants', () => {
  it('have valid provisional values', () => {
    expect([DAY0, DAY1]).toContain(DEFAULT_COUNT_MODE);
    expect(Object.values(LEAP_DAY_RULES)).toContain(LEAP_DAY_RULE);
  });

  it('omitting the mode uses DEFAULT_COUNT_MODE', () => {
    const now = at(2025, 6, 15);
    expect(countLoveDays('2025-06-01', now)).toBe(countLoveDays('2025-06-01', now, DEFAULT_COUNT_MODE));
  });

  it('an unknown mode throws', () => {
    expect(() => countLoveDays('2025-06-01', at(2025, 6, 15), 'day2')).toThrow(RangeError);
  });
});

describe('parseLocalDate', () => {
  it('parses YYYY-MM-DD as 00:00 local time (not UTC)', () => {
    const d = parseLocalDate('2025-06-15');
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()]).toEqual([
      2025, 5, 15, 0, 0,
    ]);
    // new Date('YYYY-MM-DD') is read as 00:00 UTC = 07:00 in Vietnam: exactly why it is not used.
    expect(new Date('2025-06-15').getHours()).toBe(7);
  });

  it('accepts Feb 29 in a leap year, rejects non-existent dates and bad formats', () => {
    expect(toDateKey(parseLocalDate('2024-02-29'))).toBe('2024-02-29');
    expect(isValidDateKey('2025-02-29')).toBe(false);
    expect(isValidDateKey('2025-04-31')).toBe(false);
    expect(isValidDateKey('2025-13-01')).toBe(false);
    expect(isValidDateKey('15/06/2025')).toBe(false);
    expect(isValidDateKey('2025-6-5')).toBe(false);
    expect(() => parseLocalDate('2025-02-29')).toThrow(RangeError);
  });

  it('toDateKey uses the local date even at 00:30 and 06:59', () => {
    expect(toDateKey(at(2025, 1, 1, 0, 30))).toBe('2025-01-01');
    expect(toDateKey(at(2025, 1, 1, 6, 59))).toBe('2025-01-01');
    // 23:30 UTC on Dec 31 = 06:30 on Jan 1 in Vietnam
    expect(toDateKey(new Date(Date.UTC(2024, 11, 31, 23, 30)))).toBe('2025-01-01');
  });
});

describe('countLoveDays', () => {
  it('today equals the start date: day 0 -> 0, day 1 -> 1, at any hour', () => {
    for (const [h, mi] of [[0, 0], [0, 30], [6, 59], [7, 0], [23, 59]]) {
      const now = at(2025, 6, 15, h, mi);
      expect(countLoveDays('2025-06-15', now, DAY0)).toBe(0);
      expect(countLoveDays('2025-06-15', now, DAY1)).toBe(1);
    }
  });

  it('00:30 and 06:59 local time already count as the new day', () => {
    expect(countLoveDays('2025-06-01', at(2025, 6, 15, 0, 30), DAY0)).toBe(14);
    expect(countLoveDays('2025-06-01', at(2025, 6, 15, 6, 59), DAY0)).toBe(14);
    expect(countLoveDays('2025-06-01', at(2025, 6, 15, 6, 59), DAY1)).toBe(15);
    expect(countLoveDays('2025-06-01', at(2025, 6, 14, 23, 59, 59), DAY0)).toBe(13);
  });

  it('does not drift like a UTC-based calculation', () => {
    // 2025-06-14T23:59Z = 06:59 on Jun 15 in Vietnam
    const now = new Date(Date.UTC(2025, 5, 14, 23, 59));
    const utcNaive = Math.floor((now.getTime() - Date.UTC(2025, 5, 1)) / 86400000);
    expect(utcNaive).toBe(13); // the wrong way
    expect(countLoveDays('2025-06-01', now, DAY0)).toBe(14); // the right way
  });

  it('leap year and new year rollover', () => {
    expect(countLoveDays('2024-02-28', at(2024, 3, 1), DAY0)).toBe(2);
    expect(countLoveDays('2023-02-28', at(2023, 3, 1), DAY0)).toBe(1);
    expect(countLoveDays('2024-02-29', at(2024, 3, 1, 0, 30), DAY1)).toBe(2);
    expect(countLoveDays('2024-12-31', at(2025, 1, 1, 0, 30), DAY0)).toBe(1);
    expect(countLoveDays('2024-12-31', at(2025, 1, 1, 0, 30), DAY1)).toBe(2);
    expect(countLoveDays('2020-01-01', at(2025, 1, 1), DAY0)).toBe(1827);
    expect(daysBetween('2024-01-01', '2025-01-01')).toBe(366);
    expect(daysBetween('2025-01-01', '2026-01-01')).toBe(365);
  });

  it('accepts a Date as the start date (time of day ignored)', () => {
    expect(countLoveDays(at(2025, 6, 1, 22, 0), at(2025, 6, 2, 0, 30), DAY0)).toBe(1);
  });

  it('a start date in the future returns a negative number', () => {
    expect(countLoveDays('2025-06-20', at(2025, 6, 15), DAY0)).toBe(-5);
    expect(countLoveDays('2025-06-20', at(2025, 6, 15), DAY1)).toBe(-5);
  });

  it('addDays works in calendar days', () => {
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

  it('same day -> 0-0-0; future -> null', () => {
    expect(ymd('2025-06-15', at(2025, 6, 15, 0, 30))).toEqual([0, 0, 0]);
    expect(ymd('2025-06-16', at(2025, 6, 15))).toBeNull();
  });

  it('start on Jan 31 (end of month)', () => {
    expect(ymd('2025-01-31', at(2025, 2, 27))).toEqual([0, 0, 27]);
    expect(ymd('2025-01-31', at(2025, 2, 28))).toEqual([0, 1, 0]);
    expect(ymd('2025-01-31', at(2025, 3, 1))).toEqual([0, 1, 1]);
    expect(ymd('2025-01-31', at(2025, 3, 30))).toEqual([0, 1, 30]);
    expect(ymd('2025-01-31', at(2025, 3, 31))).toEqual([0, 2, 0]);
    expect(ymd('2025-01-31', at(2025, 4, 29))).toEqual([0, 2, 29]);
    expect(ymd('2025-01-31', at(2025, 4, 30))).toEqual([0, 3, 0]);
    expect(ymd('2024-01-31', at(2024, 2, 29))).toEqual([0, 1, 0]);
  });

  it('start on Feb 29 with the Feb 28 and Mar 1 rules', () => {
    expect(ymd('2024-02-29', at(2025, 2, 27), LEAP_DAY_RULES.FEB28)).toEqual([0, 11, 29]);
    expect(ymd('2024-02-29', at(2025, 2, 28), LEAP_DAY_RULES.FEB28)).toEqual([1, 0, 0]);
    expect(ymd('2024-02-29', at(2025, 3, 1), LEAP_DAY_RULES.FEB28)).toEqual([1, 0, 1]);
    expect(ymd('2024-02-29', at(2025, 2, 28), LEAP_DAY_RULES.MAR1)).toEqual([0, 11, 30]);
    expect(ymd('2024-02-29', at(2025, 3, 1), LEAP_DAY_RULES.MAR1)).toEqual([1, 0, 0]);
    expect(ymd('2024-02-29', at(2028, 2, 28), LEAP_DAY_RULES.FEB28)).toEqual([3, 11, 30]);
    expect(ymd('2024-02-29', at(2028, 2, 29), LEAP_DAY_RULES.FEB28)).toEqual([4, 0, 0]);
  });

  it('new year rollover and at 00:30', () => {
    expect(ymd('2024-12-31', at(2025, 1, 1, 0, 30))).toEqual([0, 0, 1]);
    expect(ymd('2024-12-31', at(2025, 12, 31, 0, 30))).toEqual([1, 0, 0]);
    expect(ymd('2020-06-15', at(2025, 6, 14, 6, 59))).toEqual([4, 11, 30]);
  });
});

describe('elapsedClock', () => {
  it('hours:minutes:seconds in local time at 00:30 and 06:59', () => {
    const a = elapsedClock('2025-06-01', at(2025, 6, 15, 0, 30, 5));
    expect(a).toMatchObject({ days: 14, hours: 0, minutes: 30, seconds: 5 });
    expect(formatClock(a)).toBe('00:30:05');
    expect(a.totalSeconds).toBe(14 * 86400 + 30 * 60 + 5);

    const b = elapsedClock('2025-06-01', at(2025, 6, 15, 6, 59, 59));
    expect(formatClock(b)).toBe('06:59:59');
    expect(b.days).toBe(14);
  });

  it('runs continuously across midnight', () => {
    const before = elapsedClock('2025-06-01', at(2025, 6, 14, 23, 59, 59));
    const after = elapsedClock('2025-06-01', at(2025, 6, 15, 0, 0, 0));
    expect(after.totalSeconds - before.totalSeconds).toBe(1);
    expect(formatClock(after)).toBe('00:00:00');
  });
});

describe('milestones', () => {
  it('milestone N matches the day the counter shows N, per mode', () => {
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

  it('has 100/200/365/500/1000 days and at least 10 years, sorted by date', () => {
    const list = listMilestones('2025-01-01', at(2025, 1, 1), DAY1);
    expect(list.filter((m) => m.kind === 'days').map((m) => m.value)).toEqual([100, 200, 365, 500, 1000]);
    expect(list.filter((m) => m.kind === 'year').map((m) => m.value)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    const keys = list.map((m) => m.dateKey);
    expect([...keys].sort()).toEqual(keys);
  });

  it('the yearly anniversary of Feb 29 follows the rule', () => {
    expect(toDateKey(yearAnniversaryDate('2024-02-29', 1, LEAP_DAY_RULES.FEB28))).toBe('2025-02-28');
    expect(toDateKey(yearAnniversaryDate('2024-02-29', 1, LEAP_DAY_RULES.MAR1))).toBe('2025-03-01');
    expect(toDateKey(yearAnniversaryDate('2024-02-29', 4, LEAP_DAY_RULES.FEB28))).toBe('2028-02-29');
    expect(toDateKey(yearAnniversaryDate('2024-02-29', 1))).toBe(
      LEAP_DAY_RULE === LEAP_DAY_RULES.FEB28 ? '2025-02-28' : '2025-03-01',
    );
    expect(toDateKey(yearAnniversaryDate('2025-01-31', 1))).toBe('2026-01-31');
  });

  it('today is a milestone -> the next milestone is today, 0 days left', () => {
    const today = nextMilestone('2025-01-01', at(2025, 4, 10, 0, 30), DAY1);
    expect(today).toMatchObject({ kind: 'days', value: 100, daysLeft: 0, dateKey: '2025-04-10' });
    const tomorrow = nextMilestone('2025-01-01', at(2025, 4, 11, 6, 59), DAY1);
    expect(tomorrow).toMatchObject({ kind: 'days', value: 200, daysLeft: 99 });
    // day-0 mode: the 100 milestone is Apr 11
    expect(nextMilestone('2025-01-01', at(2025, 4, 10, 6, 59), DAY0)).toMatchObject({ value: 100, daysLeft: 1 });
  });

  it('365 days and 1 year on the same day (day-0 mode)', () => {
    const next = nextMilestone('2025-01-01', at(2026, 1, 1, 0, 30), DAY0);
    expect(next).toMatchObject({ kind: 'days', value: 365, daysLeft: 0 });
    expect(next.sameDay).toHaveLength(1);
    expect(next.sameDay[0]).toMatchObject({ kind: 'year', value: 1, daysLeft: 0 });
  });

  it('after 1000 days and more than 10 years the next milestone is next year', () => {
    const next = nextMilestone('2010-01-01', at(2025, 6, 1), DAY1);
    expect(next).toMatchObject({ kind: 'year', value: 16, dateKey: '2026-01-01', daysLeft: 214 });
  });

  it('a Feb 29 anniversary falls on today, Feb 28 of a non-leap year (Feb 28 rule)', () => {
    const next = nextMilestone('2024-02-29', at(2025, 2, 28, 0, 30), DAY1, LEAP_DAY_RULES.FEB28);
    expect(next).toMatchObject({ kind: 'year', value: 1, daysLeft: 0 });
  });
});

describe('special days', () => {
  it('today is Feb 14 -> 0 days left (even at 00:30)', () => {
    expect(nextSpecialDay(at(2025, 2, 14, 0, 30))).toMatchObject({ id: 'valentine', daysLeft: 0, dateKey: '2025-02-14' });
    expect(nextSpecialDay(at(2025, 2, 14, 6, 59))).toMatchObject({ id: 'valentine', daysLeft: 0 });
  });

  it('all 4 fixed days, taking the next occurrence', () => {
    const list = upcomingSpecialDays(at(2025, 2, 15));
    expect(list.map((s) => [s.id, s.dateKey, s.daysLeft])).toEqual([
      ['intl-womens-day', '2025-03-08', 21],
      ['vn-womens-day', '2025-10-20', 247],
      ['christmas', '2025-12-25', 313],
      ['valentine', '2026-02-14', 364],
    ]);
  });

  it('new year rollover', () => {
    expect(nextSpecialDay(at(2025, 12, 25, 6, 59))).toMatchObject({ id: 'christmas', daysLeft: 0 });
    expect(nextSpecialDay(at(2025, 12, 26, 0, 30))).toMatchObject({ id: 'valentine', dateKey: '2026-02-14', daysLeft: 50 });
  });

  it('two people\'s birthdays, including today and ages', () => {
    const birthdays = [
      { id: 'a', name: 'An', date: '2000-06-15' },
      { id: 'b', name: 'Bình', date: '12-20' },
      { id: 'c', name: 'Trống', date: '' },
    ];
    const list = upcomingSpecialDays(at(2025, 6, 15, 6, 59), { birthdays });
    expect(list[0]).toMatchObject({ id: 'a', kind: 'birthday', name: "An's birthday", person: 'An', daysLeft: 0, age: 25 });
    expect(list.find((s) => s.id === 'b')).toMatchObject({ dateKey: '2025-12-20', age: null });
    expect(list.find((s) => s.id === 'c')).toBeUndefined();
    expect(list).toHaveLength(6);
  });

  it('Feb 29 birthday follows the rule', () => {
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

  it('nextAnnualOccurrence rejects non-existent dates', () => {
    expect(() => nextAnnualOccurrence(2, 30, at(2025, 1, 1))).toThrow(RangeError);
    expect(() => nextAnnualOccurrence(13, 1, at(2025, 1, 1))).toThrow(RangeError);
  });
});

describe('language', () => {
  it('English labels and plurals by default', () => {
    const list = listMilestones('2025-01-01', at(2025, 1, 2), DAY1);
    expect(list.filter((m) => m.kind === 'days').map((m) => m.label)).toEqual(['100 days', '200 days', '365 days', '500 days', '1000 days']);
    expect(list.filter((m) => m.kind === 'year').slice(0, 2).map((m) => m.label)).toEqual(['1 year', '2 years']);
    expect(upcomingSpecialDays(at(2025, 1, 1)).map((d) => d.name)).toEqual([
      "Valentine's Day",
      "International Women's Day",
      "Vietnamese Women's Day",
      'Christmas',
    ]);
  });

  it('Vietnamese labels and names are unchanged after switching language', () => {
    setLanguage('vi', { persist: false });
    const list = listMilestones('2025-01-01', at(2025, 1, 2), DAY1);
    expect(list.filter((m) => m.kind === 'days').map((m) => m.label)).toEqual(['100 ngày', '200 ngày', '365 ngày', '500 ngày', '1000 ngày']);
    expect(list.filter((m) => m.kind === 'year').slice(0, 2).map((m) => m.label)).toEqual(['1 năm', '2 năm']);
    const days = upcomingSpecialDays(at(2025, 1, 1), { birthdays: [{ id: 'a', name: 'An', date: '06-15' }, { id: 'b', name: '', date: '06-16' }] });
    expect(days.map((d) => d.name)).toEqual(['Lễ Tình nhân', 'Quốc tế Phụ nữ', 'Sinh nhật An', 'Sinh nhật', 'Phụ nữ Việt Nam', 'Giáng sinh']);
  });

  it('English birthday names, with and without a person name', () => {
    const days = upcomingSpecialDays(at(2025, 6, 15), { birthdays: [{ id: 'a', name: 'An', date: '06-15' }, { id: 'b', name: '', date: '06-16' }] });
    expect(days.slice(0, 2).map((d) => d.name)).toEqual(["An's birthday", 'Birthday']);
  });

  it('FIXED_SPECIAL_DAYS names follow the current language', async () => {
    const { FIXED_SPECIAL_DAYS } = await import('../src/date-utils.js');
    expect(FIXED_SPECIAL_DAYS[0].name).toBe("Valentine's Day");
    setLanguage('vi', { persist: false });
    expect(FIXED_SPECIAL_DAYS[0].name).toBe('Lễ Tình nhân');
  });
});
