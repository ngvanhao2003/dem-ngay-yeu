/**
 * Date-calculation core for the Love Days app.
 *
 * Principles:
 * - Every calculation uses the device's LOCAL CALENDAR DATE (year/month/day via
 *   getFullYear/getMonth/getDate). UTC is never used: no new Date('YYYY-MM-DD'),
 *   no Date.parse, no Date.UTC, no getUTC*, no toISOString.
 *   (With UTC, at UTC+7 between 00:00 and 07:00 the result would be off by one day.)
 * - The number of days between two calendar dates is computed from a Gregorian "day number"
 *   (the days_from_civil algorithm), not by dividing milliseconds, so DST does not matter.
 * - Every function is pure: the current time ('now') is always passed in as a parameter.
 *
 * A "date" parameter (DateInput) accepts one of:
 *   - a 'YYYY-MM-DD' string (a local calendar date),
 *   - a Date object (year/month/day in local time; time of day ignored),
 *   - an { y, m, d } object with m from 1 to 12.
 */

import { translator } from './i18n.js';

// ---------------------------------------------------------------------------
// Configuration constants. NOT FINAL: each value is set in exactly one place below.
// ---------------------------------------------------------------------------

/** Two ways of counting: 'day0' = the start date is day 0; 'day1' = the start date is day 1. */
export const COUNT_MODES = Object.freeze({ DAY0: 'day0', DAY1: 'day1' });

/**
 * Default count mode.
 * NOT FINAL: undecided whether the default is 'day 1' or 'day 0'. Provisional value: 'day1'.
 * To change it, edit only this line.
 */
export const DEFAULT_COUNT_MODE = COUNT_MODES.DAY1;

/** Conventions for the yearly anniversary of Feb 29 in a non-leap year. */
export const LEAP_DAY_RULES = Object.freeze({ FEB28: 'feb28', MAR1: 'mar1' });

/**
 * Convention for the yearly anniversary of Feb 29 in a non-leap year
 * (applies to full-year anniversaries, year–month–day conversion and Feb 29 birthdays).
 * NOT FINAL: the spec suggests Feb 28. Provisional value: 'feb28'. To change it, edit only this line.
 */
export const LEAP_DAY_RULE = LEAP_DAY_RULES.FEB28;

/** Milestones counted in days. */
export const DAY_MILESTONES = Object.freeze([100, 200, 365, 500, 1000]);

const t = translator({
  en: {
    days: ({ n }) => `${n} ${n === 1 ? 'day' : 'days'}`,
    years: ({ n }) => `${n} ${n === 1 ? 'year' : 'years'}`,
    valentine: "Valentine's Day",
    'intl-womens-day': "International Women's Day",
    'vn-womens-day': "Vietnamese Women's Day",
    christmas: 'Christmas',
    birthday: 'Birthday',
    birthdayOf: ({ name }) => `${name}'s birthday`,
  },
  vi: {
    days: ({ n }) => `${n} ngày`,
    years: ({ n }) => `${n} năm`,
    valentine: 'Lễ Tình nhân',
    'intl-womens-day': 'Quốc tế Phụ nữ',
    'vn-womens-day': 'Phụ nữ Việt Nam',
    christmas: 'Giáng sinh',
    birthday: 'Sinh nhật',
    birthdayOf: ({ name }) => `Sinh nhật ${name}`,
  },
});

// `name` is a getter so it is translated each time it is read.
const specialDay = (id, month, day) =>
  Object.freeze({
    id,
    get name() {
      return t(id);
    },
    month,
    day,
  });

/** Fixed special days of the year (Gregorian calendar). `name` is translated when read. */
export const FIXED_SPECIAL_DAYS = Object.freeze([
  specialDay('valentine', 2, 14),
  specialDay('intl-womens-day', 3, 8),
  specialDay('vn-womens-day', 10, 20),
  specialDay('christmas', 12, 25),
]);

/** Minimum number of yearly anniversaries listed. */
const MIN_YEAR_ANNIVERSARIES = 10;

// ---------------------------------------------------------------------------
// Gregorian calendar: internal helpers working on { y, m, d } (m = 1..12)
// ---------------------------------------------------------------------------

export function isLeapYear(y) {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

export function daysInMonth(y, m) {
  if (m === 2) return isLeapYear(y) ? 29 : 28;
  return [4, 6, 9, 11].includes(m) ? 30 : 31;
}

/** Day number counted from 1970-01-01 in the Gregorian calendar (no time zone involved). */
function dayNumber({ y, m, d }) {
  const yy = m <= 2 ? y - 1 : y;
  const era = Math.floor(yy / 400);
  const yoe = yy - era * 400;
  const mp = (m + 9) % 12; // March = 0
  const doy = Math.floor((153 * mp + 2) / 5) + d - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

/** Inverse of dayNumber. */
function fromDayNumber(n) {
  const z = n + 719468;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor(
    (doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365,
  );
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const m = mp < 10 ? mp + 3 : mp - 9;
  const y = yoe + era * 400 + (m <= 2 ? 1 : 0);
  return { y, m, d };
}

function isValidCivil(y, m, d) {
  return (
    Number.isInteger(y) &&
    Number.isInteger(m) &&
    Number.isInteger(d) &&
    m >= 1 &&
    m <= 12 &&
    d >= 1 &&
    d <= daysInMonth(y, m)
  );
}

const DATE_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Convert a DateInput to { y, m, d } in the local calendar. Throws if invalid. */
function toCivil(input) {
  if (typeof input === 'string') {
    const match = DATE_KEY_RE.exec(input.trim());
    if (!match) throw new RangeError(`Date is not in YYYY-MM-DD format: "${input}"`);
    const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
    if (!isValidCivil(y, m, d)) throw new RangeError(`Date does not exist: "${input}"`);
    return { y, m, d };
  }
  if (input instanceof Date) {
    if (Number.isNaN(input.getTime())) throw new RangeError('Invalid Date');
    return { y: input.getFullYear(), m: input.getMonth() + 1, d: input.getDate() };
  }
  if (input && typeof input === 'object' && isValidCivil(input.y, input.m, input.d)) {
    return { y: input.y, m: input.m, d: input.d };
  }
  throw new TypeError('Expected a YYYY-MM-DD string, a Date or { y, m, d }');
}

function requireNow(now) {
  if (!(now instanceof Date) || Number.isNaN(now.getTime())) {
    throw new TypeError("The 'now' parameter must be a valid Date");
  }
  return now;
}

/** Create a Date at 00:00 local time for the day { y, m, d }. */
function civilToLocalDate({ y, m, d }) {
  const date = new Date(2000, 0, 1, 0, 0, 0, 0);
  date.setFullYear(y, m - 1, d); // setFullYear so that years 0–99 are not read as 19xx
  return date;
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function civilKey({ y, m, d }) {
  return `${String(y).padStart(4, '0')}-${pad2(m)}-${pad2(d)}`;
}

function addDaysCivil(civil, days) {
  return fromDayNumber(dayNumber(civil) + days);
}

/** The anniversary of (month, day) in year y, applying the Feb 29 convention. */
function resolveAnnual(y, month, day, leapRule) {
  if (month === 2 && day === 29 && !isLeapYear(y)) {
    return leapRule === LEAP_DAY_RULES.MAR1 ? { y, m: 3, d: 1 } : { y, m: 2, d: 28 };
  }
  return { y, m: month, d: day };
}

/**
 * Add months to a date. If the target month lacks that day, use the last day of the month
 * (Jan 31 + 1 month = Feb 28 or 29). Feb 29 landing in February of a non-leap year follows LEAP_DAY_RULE.
 */
function addMonthsCivil(start, months, leapRule) {
  const total = start.y * 12 + (start.m - 1) + months;
  const y = Math.floor(total / 12);
  const m = total - y * 12 + 1;
  if (start.d <= daysInMonth(y, m)) return { y, m, d: start.d };
  if (start.m === 2 && start.d === 29 && m === 2) return resolveAnnual(y, 2, 29, leapRule);
  return { y, m, d: daysInMonth(y, m) };
}

function modeOffset(mode) {
  if (mode === COUNT_MODES.DAY1) return 1;
  if (mode === COUNT_MODES.DAY0) return 0;
  throw new RangeError(`Invalid count mode: "${mode}"`);
}

function checkLeapRule(rule) {
  if (rule !== LEAP_DAY_RULES.FEB28 && rule !== LEAP_DAY_RULES.MAR1) {
    throw new RangeError(`Invalid Feb 29 rule: "${rule}"`);
  }
  return rule;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Parse a 'YYYY-MM-DD' string into a Date at 00:00 local time.
 * (new Date('YYYY-MM-DD') is read as 00:00 UTC = 07:00 in Vietnam, so it is not used.)
 * Throws RangeError if the format is wrong or the date does not exist (e.g. 2025-02-29).
 */
export function parseLocalDate(text) {
  if (typeof text !== 'string') throw new TypeError('Expected a YYYY-MM-DD string');
  return civilToLocalDate(toCivil(text));
}

/** True if the string is a real 'YYYY-MM-DD' date. */
export function isValidDateKey(text) {
  try {
    parseLocalDate(text);
    return true;
  } catch {
    return false;
  }
}

/** Format a date (local calendar) as 'YYYY-MM-DD'. */
export function toDateKey(input) {
  return civilKey(toCivil(input));
}

/** Date at 00:00 local time of the same calendar day. */
export function startOfLocalDay(input) {
  return civilToLocalDate(toCivil(input));
}

/** Calendar days from `from` to `to` (negative if `to` is before `from`). */
export function daysBetween(from, to) {
  return dayNumber(toCivil(to)) - dayNumber(toCivil(from));
}

/** Add n calendar days; returns a Date at 00:00 local time. */
export function addDays(input, n) {
  return civilToLocalDate(addDaysCivil(toCivil(input), n));
}

/**
 * The number of love days shown on the counter.
 * - 'day0': today equals the start date -> 0.
 * - 'day1': today equals the start date -> 1.
 * If the start date is in the future, returns a negative number: -(days left until the start date),
 * with no mode offset added.
 */
export function countLoveDays(start, now, mode = DEFAULT_COUNT_MODE) {
  const offset = modeOffset(mode);
  const diff = daysBetween(start, requireNow(now));
  return diff < 0 ? diff : diff + offset;
}

/**
 * Convert the span from the start date to today into calendar years–months–days.
 * Independent of the count mode: one full year is reached exactly on the anniversary date.
 * A month lacking the day uses its last day (start Jan 31 -> one month on Feb 28 or 29).
 * Returns null if the start date is in the future.
 */
export function yearsMonthsDays(start, now, leapRule = LEAP_DAY_RULE) {
  checkLeapRule(leapRule);
  const s = toCivil(start);
  const t = toCivil(requireNow(now));
  const target = dayNumber(t);
  if (target < dayNumber(s)) return null;
  let months = (t.y - s.y) * 12 + (t.m - s.m);
  while (months > 0 && dayNumber(addMonthsCivil(s, months, leapRule)) > target) months -= 1;
  const days = target - dayNumber(addMonthsCivil(s, months, leapRule));
  return { years: Math.floor(months / 12), months: months % 12, days, totalMonths: months };
}

/**
 * Data for the running clock: calendar days elapsed ('day0' style, negative before the start date)
 * and the hours:minutes:seconds elapsed in today's local time.
 * totalSeconds = days*86400 + seconds of the day (calendar-based, so DST does not skew it).
 */
export function elapsedClock(start, now) {
  requireNow(now);
  const days = daysBetween(start, now);
  const hours = now.getHours();
  const minutes = now.getMinutes();
  const seconds = now.getSeconds();
  return {
    days,
    hours,
    minutes,
    seconds,
    totalSeconds: days * 86400 + hours * 3600 + minutes * 60 + seconds,
  };
}

/** 'HH:MM:SS' from an elapsedClock result (or any { hours, minutes, seconds }). */
export function formatClock({ hours, minutes, seconds }) {
  return `${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)}`;
}

/** The day on which the counter shows exactly N in the selected mode (Date at 00:00 local). */
export function dateForDayCount(start, n, mode = DEFAULT_COUNT_MODE) {
  return civilToLocalDate(addDaysCivil(toCivil(start), n - modeOffset(mode)));
}

/** The k-year anniversary date (Date at 00:00 local), applying the Feb 29 convention. */
export function yearAnniversaryDate(start, k, leapRule = LEAP_DAY_RULE) {
  checkLeapRule(leapRule);
  return civilToLocalDate(addMonthsCivil(toCivil(start), 12 * k, leapRule));
}

/**
 * List of milestones sorted by date (on the same day, day milestones come before year milestones).
 * - Day milestone N: the day on which the counter shows N in `mode`.
 * - Year milestone k: the k-year anniversary (calendar-based, independent of the count mode).
 * Lists at least 10 years and always at least one year milestone after today.
 * Each: { kind: 'days'|'year', value, label, date, dateKey, dayCount, daysLeft, passed }
 *   label is translated when listed; dayCount = counter value on that day; daysLeft = days from today (0 = today).
 */
export function listMilestones(start, now, mode = DEFAULT_COUNT_MODE, leapRule = LEAP_DAY_RULE) {
  const offset = modeOffset(mode);
  checkLeapRule(leapRule);
  const s = toCivil(start);
  const today = dayNumber(toCivil(requireNow(now)));
  const startNo = dayNumber(s);

  const make = (kind, value, label, civil) => {
    const no = dayNumber(civil);
    return {
      kind,
      value,
      label,
      date: civilToLocalDate(civil),
      dateKey: civilKey(civil),
      dayCount: no - startNo + offset,
      daysLeft: no - today,
      passed: no < today,
    };
  };

  const items = DAY_MILESTONES.map((n) =>
    make('days', n, t('days', { n }), addDaysCivil(s, n - offset)),
  );

  const elapsed = yearsMonthsDays(s, now, leapRule);
  const yearCount = Math.max(MIN_YEAR_ANNIVERSARIES, (elapsed ? elapsed.years : 0) + 1);
  for (let k = 1; k <= yearCount; k += 1) {
    items.push(make('year', k, t('years', { n: k }), addMonthsCivil(s, 12 * k, leapRule)));
  }

  const kindOrder = { days: 0, year: 1 };
  return items.sort((a, b) => a.daysLeft - b.daysLeft || kindOrder[a.kind] - kindOrder[b.kind]);
}

/**
 * The next milestone from today (if today is a milestone, returns it with daysLeft = 0).
 * Adds a `sameDay` field: other milestones falling on the same day (e.g. 365 days and 1 year).
 */
export function nextMilestone(start, now, mode = DEFAULT_COUNT_MODE, leapRule = LEAP_DAY_RULE) {
  const upcoming = listMilestones(start, now, mode, leapRule).filter((m) => m.daysLeft >= 0);
  const [first] = upcoming;
  return {
    ...first,
    sameDay: upcoming.slice(1).filter((m) => m.daysLeft === first.daysLeft),
  };
}

/**
 * The next occurrence (today included) of a yearly recurring day (month 1..12, day 1..31).
 * Feb 29 in a non-leap year follows LEAP_DAY_RULE.
 * Returns { date, dateKey, year, daysLeft }.
 */
export function nextAnnualOccurrence(month, day, now, leapRule = LEAP_DAY_RULE) {
  checkLeapRule(leapRule);
  if (!isValidCivil(2000, month, day)) {
    throw new RangeError(`Invalid day of year: ${month}/${day}`);
  }
  const t = toCivil(requireNow(now));
  const today = dayNumber(t);
  for (let y = t.y; ; y += 1) {
    const occ = resolveAnnual(y, month, day, leapRule);
    const no = dayNumber(occ);
    if (no >= today) {
      return { date: civilToLocalDate(occ), dateKey: civilKey(occ), year: y, daysLeft: no - today };
    }
  }
}

/** Parse a birthday: 'YYYY-MM-DD' (with year) or 'MM-DD' (without year). */
function parseBirthday(text) {
  const short = /^(\d{2})-(\d{2})$/.exec(String(text).trim());
  if (short) {
    const month = Number(short[1]);
    const day = Number(short[2]);
    if (!isValidCivil(2000, month, day)) throw new RangeError(`Invalid birthday: "${text}"`);
    return { year: null, month, day };
  }
  const c = toCivil(String(text));
  return { year: c.y, month: c.m, day: c.d };
}

/**
 * Upcoming special days sorted by days left (0 = today).
 * options.birthdays: [{ id, name, date: 'YYYY-MM-DD' | 'MM-DD' }]; entries without a date are skipped.
 * Each: { id, name, kind: 'fixed'|'birthday', month, day, date, dateKey, year, daysLeft, age, person? }
 *   name is translated when listed; person = the birthday person's name as entered (birthdays only, if given);
 *   age = the age turned on the next birthday (null if the birth year is unknown or it is not a birthday).
 */
export function upcomingSpecialDays(now, { birthdays = [], leapRule = LEAP_DAY_RULE } = {}) {
  requireNow(now);
  const items = FIXED_SPECIAL_DAYS.map((sd) => ({
    id: sd.id,
    name: t(sd.id),
    kind: 'fixed',
    month: sd.month,
    day: sd.day,
    age: null,
    ...nextAnnualOccurrence(sd.month, sd.day, now, leapRule),
  }));
  birthdays.forEach((b, index) => {
    if (!b || !b.date) return;
    const { year, month, day } = parseBirthday(b.date);
    const occ = nextAnnualOccurrence(month, day, now, leapRule);
    items.push({
      id: b.id ?? `birthday-${index + 1}`,
      name: b.name ? t('birthdayOf', { name: b.name }) : t('birthday'),
      person: b.name || null,
      kind: 'birthday',
      month,
      day,
      age: year === null ? null : occ.year - year,
      ...occ,
    });
  });
  return items.sort((a, b) => a.daysLeft - b.daysLeft);
}

/** The nearest special day (today included). */
export function nextSpecialDay(now, options) {
  return upcomingSpecialDays(now, options)[0];
}
