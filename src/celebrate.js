// Ngày cần ăn mừng (mốc yêu nhau, kỷ niệm tròn năm, sinh nhật, ngày lễ). Mỗi dịp mang `theme`:
// kiểu pháo hoa riêng trong fireworks.js (love, birthday, valentine, intl-womens-day, vn-womens-day, christmas).
import { listMilestones, upcomingSpecialDays } from './date-utils.js';

/** Biểu tượng và lời chúc cho ngày lễ cố định (id theo FIXED_SPECIAL_DAYS trong date-utils.js). */
const HOLIDAYS = {
  valentine: { icon: '💝', title: 'Chúc mừng Valentine!' },
  'intl-womens-day': { icon: '💐', title: 'Chúc mừng ngày Quốc tế Phụ nữ 8/3!' },
  'vn-womens-day': { icon: '🌷', title: 'Chúc mừng ngày Phụ nữ Việt Nam 20/10!' },
  christmas: { icon: '🎄', title: 'Giáng sinh an lành!' },
};

/** Biểu tượng của một ngày đặc biệt: ngày lễ theo bảng trên, sinh nhật 🎂, còn lại ✨. */
export const specialIcon = (id) => HOLIDAYS[id]?.icon || (String(id).startsWith('birthday') ? '🎂' : '✨');

/**
 * Những dịp rơi đúng hôm nay, theo thứ tự: mốc ngày (100, 200, 365, 500, 1000 ngày) và kỷ niệm tròn năm,
 * sinh nhật, rồi ngày lễ (Valentine, 8/3, 20/10, Giáng sinh).
 * birthdays: [{ id, name, date }] như upcomingSpecialDays nhận.
 */
export function todayCelebrations({ startDate, countMode, birthdays = [] }, now) {
  const love = [];
  if (startDate) {
    for (const m of listMilestones(startDate, now, countMode)) {
      if (m.daysLeft !== 0) continue;
      love.push(
        m.kind === 'year'
          ? { kind: 'anniversary', theme: 'love', icon: '💍', title: `Kỷ niệm ${m.label} yêu nhau!` }
          : { kind: 'milestone', theme: 'love', icon: '💗', title: `Hôm nay tròn ${m.label} yêu nhau!` },
      );
    }
  }
  const births = [];
  const holidays = [];
  for (const d of upcomingSpecialDays(now, { birthdays })) {
    if (d.daysLeft !== 0) continue;
    if (d.kind === 'birthday') {
      births.push({
        kind: 'birthday',
        theme: 'birthday',
        icon: '🎂',
        title: `Chúc mừng ${d.name.replace(/^Sinh nhật/, 'sinh nhật')}!`,
        sub: d.age != null ? `Tròn ${d.age} tuổi` : null,
      });
    } else {
      const g = HOLIDAYS[d.id];
      holidays.push({ kind: 'holiday', theme: g ? d.id : 'love', icon: g?.icon ?? '✨', title: g?.title ?? `Chúc mừng ${d.name}!` });
    }
  }
  return [...love, ...births, ...holidays];
}
