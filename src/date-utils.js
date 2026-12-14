/**
 * Lõi tính ngày cho app Đếm ngày yêu.
 *
 * Nguyên tắc:
 * - Mọi phép tính dựa trên NGÀY LỊCH GIỜ ĐỊA PHƯƠNG của máy (năm/tháng/ngày lấy bằng
 *   getFullYear/getMonth/getDate). Không dùng UTC ở bất kỳ đâu: không new Date('YYYY-MM-DD'),
 *   không Date.parse, không Date.UTC, không getUTC*, không toISOString.
 *   (Nếu tính theo UTC, ở UTC+7 trong khoảng 0h–7h sáng sẽ lệch 1 ngày.)
 * - Số ngày giữa hai ngày lịch được tính bằng "số thứ tự ngày" theo lịch Gregory
 *   (thuật toán days_from_civil), không chia mili-giây nên không phụ thuộc giờ mùa hè.
 * - Mọi hàm là hàm thuần: thời điểm hiện tại ('now') luôn được truyền vào qua tham số.
 *
 * Tham số kiểu "ngày" (DateInput) nhận một trong:
 *   - chuỗi 'YYYY-MM-DD' (hiểu là ngày lịch địa phương),
 *   - đối tượng Date (lấy năm/tháng/ngày theo giờ địa phương, bỏ qua giờ phút),
 *   - đối tượng { y, m, d } với m từ 1 đến 12.
 */

// ---------------------------------------------------------------------------
// Hằng số cấu hình. CHƯA CHỐT: mỗi giá trị chỉ được đặt ở đúng một chỗ dưới đây.
// ---------------------------------------------------------------------------

/** Hai cách đếm: 'day0' = ngày bắt đầu là ngày 0; 'day1' = ngày bắt đầu là ngày 1. */
export const COUNT_MODES = Object.freeze({ DAY0: 'day0', DAY1: 'day1' });

/**
 * Cách đếm mặc định.
 * CHƯA CHỐT: chưa quyết định mặc định là 'ngày 1' hay 'ngày 0'. Giá trị tạm: 'day1'.
 * Muốn đổi chỉ sửa đúng dòng này.
 */
export const DEFAULT_COUNT_MODE = COUNT_MODES.DAY1;

/** Các quy ước cho kỷ niệm năm của ngày 29/2 khi năm đó không nhuận. */
export const LEAP_DAY_RULES = Object.freeze({ FEB28: 'feb28', MAR1: 'mar1' });

/**
 * Quy ước kỷ niệm năm của ngày 29/2 rơi vào năm không nhuận
 * (áp dụng cho kỷ niệm tròn năm, quy đổi năm–tháng–ngày và sinh nhật 29/2).
 * CHƯA CHỐT: tài liệu gợi ý 28/2. Giá trị tạm: 'feb28'. Muốn đổi chỉ sửa đúng dòng này.
 */
export const LEAP_DAY_RULE = LEAP_DAY_RULES.FEB28;

/** Các mốc theo số ngày. */
export const DAY_MILESTONES = Object.freeze([100, 200, 365, 500, 1000]);

/** Ngày đặc biệt cố định trong năm (dương lịch). */
export const FIXED_SPECIAL_DAYS = Object.freeze([
  Object.freeze({ id: 'valentine', name: 'Lễ Tình nhân', month: 2, day: 14 }),
  Object.freeze({ id: 'intl-womens-day', name: 'Quốc tế Phụ nữ', month: 3, day: 8 }),
  Object.freeze({ id: 'vn-womens-day', name: 'Phụ nữ Việt Nam', month: 10, day: 20 }),
  Object.freeze({ id: 'christmas', name: 'Giáng sinh', month: 12, day: 25 }),
]);

/** Số năm kỷ niệm tối thiểu được liệt kê. */
const MIN_YEAR_ANNIVERSARIES = 10;

// ---------------------------------------------------------------------------
// Lịch Gregory: các hàm nội bộ làm việc trên { y, m, d } (m = 1..12)
// ---------------------------------------------------------------------------

export function isLeapYear(y) {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

export function daysInMonth(y, m) {
  if (m === 2) return isLeapYear(y) ? 29 : 28;
  return [4, 6, 9, 11].includes(m) ? 30 : 31;
}

/** Số thứ tự ngày tính từ 1970-01-01 theo lịch Gregory (không liên quan múi giờ). */
function dayNumber({ y, m, d }) {
  const yy = m <= 2 ? y - 1 : y;
  const era = Math.floor(yy / 400);
  const yoe = yy - era * 400;
  const mp = (m + 9) % 12; // tháng 3 = 0
  const doy = Math.floor((153 * mp + 2) / 5) + d - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

/** Ngược lại của dayNumber. */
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

/** Chuyển DateInput thành { y, m, d } theo lịch địa phương. Ném lỗi nếu không hợp lệ. */
function toCivil(input) {
  if (typeof input === 'string') {
    const match = DATE_KEY_RE.exec(input.trim());
    if (!match) throw new RangeError(`Ngày không đúng dạng YYYY-MM-DD: "${input}"`);
    const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
    if (!isValidCivil(y, m, d)) throw new RangeError(`Ngày không tồn tại: "${input}"`);
    return { y, m, d };
  }
  if (input instanceof Date) {
    if (Number.isNaN(input.getTime())) throw new RangeError('Date không hợp lệ');
    return { y: input.getFullYear(), m: input.getMonth() + 1, d: input.getDate() };
  }
  if (input && typeof input === 'object' && isValidCivil(input.y, input.m, input.d)) {
    return { y: input.y, m: input.m, d: input.d };
  }
  throw new TypeError('Cần chuỗi YYYY-MM-DD, Date hoặc { y, m, d }');
}

function requireNow(now) {
  if (!(now instanceof Date) || Number.isNaN(now.getTime())) {
    throw new TypeError("Tham số 'now' phải là một Date hợp lệ");
  }
  return now;
}

/** Tạo Date lúc 0h giờ địa phương của ngày { y, m, d }. */
function civilToLocalDate({ y, m, d }) {
  const date = new Date(2000, 0, 1, 0, 0, 0, 0);
  date.setFullYear(y, m - 1, d); // setFullYear để năm 0–99 không bị hiểu thành 19xx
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

/** Ngày kỷ niệm năm của (tháng, ngày) trong năm y, áp dụng quy ước 29/2. */
function resolveAnnual(y, month, day, leapRule) {
  if (month === 2 && day === 29 && !isLeapYear(y)) {
    return leapRule === LEAP_DAY_RULES.MAR1 ? { y, m: 3, d: 1 } : { y, m: 2, d: 28 };
  }
  return { y, m: month, d: day };
}

/**
 * Cộng tháng vào một ngày. Nếu tháng đích không có ngày đó thì lấy ngày cuối tháng
 * (31/1 + 1 tháng = 28/2 hoặc 29/2). Riêng 29/2 sang tháng 2 năm không nhuận thì theo LEAP_DAY_RULE.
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
  throw new RangeError(`Chế độ đếm không hợp lệ: "${mode}"`);
}

function checkLeapRule(rule) {
  if (rule !== LEAP_DAY_RULES.FEB28 && rule !== LEAP_DAY_RULES.MAR1) {
    throw new RangeError(`Quy ước 29/2 không hợp lệ: "${rule}"`);
  }
  return rule;
}

// ---------------------------------------------------------------------------
// API công khai
// ---------------------------------------------------------------------------

/**
 * Đọc chuỗi 'YYYY-MM-DD' thành Date lúc 0h giờ địa phương.
 * (new Date('YYYY-MM-DD') bị hiểu là 0h UTC = 7h sáng ở Việt Nam, nên không dùng.)
 * Ném RangeError nếu sai dạng hoặc ngày không tồn tại (ví dụ 2025-02-29).
 */
export function parseLocalDate(text) {
  if (typeof text !== 'string') throw new TypeError('Cần chuỗi YYYY-MM-DD');
  return civilToLocalDate(toCivil(text));
}

/** true nếu chuỗi là ngày 'YYYY-MM-DD' có thật. */
export function isValidDateKey(text) {
  try {
    parseLocalDate(text);
    return true;
  } catch {
    return false;
  }
}

/** Định dạng một ngày (theo lịch địa phương) thành 'YYYY-MM-DD'. */
export function toDateKey(input) {
  return civilKey(toCivil(input));
}

/** Date lúc 0h giờ địa phương của cùng ngày lịch. */
export function startOfLocalDay(input) {
  return civilToLocalDate(toCivil(input));
}

/** Số ngày lịch từ `from` đến `to` (âm nếu `to` trước `from`). */
export function daysBetween(from, to) {
  return dayNumber(toCivil(to)) - dayNumber(toCivil(from));
}

/** Cộng n ngày lịch, trả về Date lúc 0h giờ địa phương. */
export function addDays(input, n) {
  return civilToLocalDate(addDaysCivil(toCivil(input), n));
}

/**
 * Số ngày yêu hiển thị trên bộ đếm.
 * - 'day0': hôm nay trùng ngày bắt đầu -> 0.
 * - 'day1': hôm nay trùng ngày bắt đầu -> 1.
 * Nếu ngày bắt đầu còn ở tương lai, trả về số âm: -(số ngày còn lại tới ngày bắt đầu),
 * không cộng thêm theo chế độ.
 */
export function countLoveDays(start, now, mode = DEFAULT_COUNT_MODE) {
  const offset = modeOffset(mode);
  const diff = daysBetween(start, requireNow(now));
  return diff < 0 ? diff : diff + offset;
}

/**
 * Quy đổi khoảng thời gian từ ngày bắt đầu tới hôm nay ra năm–tháng–ngày lịch.
 * Không phụ thuộc chế độ đếm: tròn 1 năm đúng vào ngày kỷ niệm năm.
 * Tháng thiếu ngày thì lấy ngày cuối tháng (bắt đầu 31/1 -> tròn 1 tháng vào 28/2 hoặc 29/2).
 * Trả về null nếu ngày bắt đầu còn ở tương lai.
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
 * Dữ liệu cho đồng hồ chạy liên tục: số ngày lịch đã qua (kiểu 'day0', có thể âm nếu chưa tới
 * ngày bắt đầu) và giờ:phút:giây đã trôi qua trong ngày hôm nay theo giờ địa phương.
 * totalSeconds = days*86400 + giây trong ngày (tính theo lịch nên không lệch vì giờ mùa hè).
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

/** 'HH:MM:SS' từ kết quả elapsedClock (hoặc bất kỳ { hours, minutes, seconds }). */
export function formatClock({ hours, minutes, seconds }) {
  return `${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)}`;
}

/** Ngày mà bộ đếm hiển thị đúng N theo chế độ đang chọn (Date 0h địa phương). */
export function dateForDayCount(start, n, mode = DEFAULT_COUNT_MODE) {
  return civilToLocalDate(addDaysCivil(toCivil(start), n - modeOffset(mode)));
}

/** Ngày kỷ niệm tròn k năm (Date 0h địa phương), áp dụng quy ước 29/2. */
export function yearAnniversaryDate(start, k, leapRule = LEAP_DAY_RULE) {
  checkLeapRule(leapRule);
  return civilToLocalDate(addMonthsCivil(toCivil(start), 12 * k, leapRule));
}

/**
 * Danh sách mốc kỷ niệm, sắp theo ngày (cùng ngày thì mốc số ngày đứng trước mốc năm).
 * - Mốc số ngày N: ngày mà bộ đếm hiển thị N theo `mode`.
 * - Mốc năm k: ngày kỷ niệm tròn k năm (theo lịch, không phụ thuộc chế độ đếm).
 * Liệt kê ít nhất 10 năm và luôn có ít nhất một mốc năm sau hôm nay.
 * Mỗi mốc: { kind: 'days'|'year', value, label, date, dateKey, dayCount, daysLeft, passed }
 *   dayCount = số bộ đếm hiển thị vào ngày đó; daysLeft = số ngày từ hôm nay tới mốc (0 = hôm nay).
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
    make('days', n, `${n} ngày`, addDaysCivil(s, n - offset)),
  );

  const elapsed = yearsMonthsDays(s, now, leapRule);
  const yearCount = Math.max(MIN_YEAR_ANNIVERSARIES, (elapsed ? elapsed.years : 0) + 1);
  for (let k = 1; k <= yearCount; k += 1) {
    items.push(make('year', k, `${k} năm`, addMonthsCivil(s, 12 * k, leapRule)));
  }

  const kindOrder = { days: 0, year: 1 };
  return items.sort((a, b) => a.daysLeft - b.daysLeft || kindOrder[a.kind] - kindOrder[b.kind]);
}

/**
 * Mốc kế tiếp tính từ hôm nay (hôm nay đúng là mốc thì trả về mốc đó với daysLeft = 0).
 * Thêm trường `sameDay`: các mốc khác rơi cùng ngày (ví dụ 365 ngày và 1 năm).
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
 * Lần tới (kể cả hôm nay) của một ngày lặp lại hằng năm (tháng 1..12, ngày 1..31).
 * 29/2 ở năm không nhuận theo LEAP_DAY_RULE.
 * Trả về { date, dateKey, year, daysLeft }.
 */
export function nextAnnualOccurrence(month, day, now, leapRule = LEAP_DAY_RULE) {
  checkLeapRule(leapRule);
  if (!isValidCivil(2000, month, day)) {
    throw new RangeError(`Ngày trong năm không hợp lệ: ${day}/${month}`);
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

/** Đọc ngày sinh: 'YYYY-MM-DD' (có năm) hoặc 'MM-DD' (không có năm). */
function parseBirthday(text) {
  const short = /^(\d{2})-(\d{2})$/.exec(String(text).trim());
  if (short) {
    const month = Number(short[1]);
    const day = Number(short[2]);
    if (!isValidCivil(2000, month, day)) throw new RangeError(`Ngày sinh không hợp lệ: "${text}"`);
    return { year: null, month, day };
  }
  const c = toCivil(String(text));
  return { year: c.y, month: c.m, day: c.d };
}

/**
 * Các ngày đặc biệt sắp tới, sắp theo số ngày còn lại (0 = hôm nay).
 * options.birthdays: [{ id, name, date: 'YYYY-MM-DD' | 'MM-DD' }]; mục thiếu date bị bỏ qua.
 * Mỗi mục: { id, name, kind: 'fixed'|'birthday', month, day, date, dateKey, year, daysLeft, age }
 *   age = tuổi tròn vào lần sinh nhật tới (null nếu không biết năm sinh hoặc không phải sinh nhật).
 */
export function upcomingSpecialDays(now, { birthdays = [], leapRule = LEAP_DAY_RULE } = {}) {
  requireNow(now);
  const items = FIXED_SPECIAL_DAYS.map((sd) => ({
    id: sd.id,
    name: sd.name,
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
      name: b.name ? `Sinh nhật ${b.name}` : 'Sinh nhật',
      kind: 'birthday',
      month,
      day,
      age: year === null ? null : occ.year - year,
      ...occ,
    });
  });
  return items.sort((a, b) => a.daysLeft - b.daysLeft);
}

/** Ngày đặc biệt gần nhất (kể cả hôm nay). */
export function nextSpecialDay(now, options) {
  return upcomingSpecialDays(now, options)[0];
}
