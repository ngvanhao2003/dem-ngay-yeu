// Occasions to celebrate (love milestones, yearly anniversaries, birthdays, holidays). Each carries a `theme`:
// its own fireworks style in fireworks.js (love, birthday, valentine, intl-womens-day, vn-womens-day, christmas).
import { listMilestones, upcomingSpecialDays } from './date-utils.js';
import { translator } from './i18n.js';

const t = translator({
  en: {
    valentine: 'Happy Valentine\'s Day!',
    'intl-womens-day': 'Happy International Women\'s Day!',
    'vn-womens-day': 'Happy Vietnamese Women\'s Day!',
    christmas: 'Merry Christmas!',
    anniversary: ({ value }) => `Happy ${value}-year anniversary!`,
    milestone: ({ label }) => `Happy ${label} together!`,
    birthdayNamed: ({ name }) => `Happy birthday, ${name}!`,
    birthday: 'Happy birthday!',
    turning: ({ age }) => `Turning ${age}`,
    holiday: ({ name }) => `Happy ${name}!`,
  },
  vi: {
    valentine: 'Chúc mừng Valentine!',
    'intl-womens-day': 'Chúc mừng ngày Quốc tế Phụ nữ 8/3!',
    'vn-womens-day': 'Chúc mừng ngày Phụ nữ Việt Nam 20/10!',
    christmas: 'Giáng sinh an lành!',
    anniversary: ({ label }) => `Kỷ niệm ${label} yêu nhau!`,
    milestone: ({ label }) => `Hôm nay tròn ${label} yêu nhau!`,
    birthdayNamed: ({ name }) => `Chúc mừng sinh nhật ${name}!`,
    birthday: 'Chúc mừng sinh nhật!',
    turning: ({ age }) => `Tròn ${age} tuổi`,
    holiday: ({ name }) => `Chúc mừng ${name}!`,
  },
});

/** Icons for the fixed holidays (ids as in FIXED_SPECIAL_DAYS in date-utils.js). */
const HOLIDAY_ICONS = {
  valentine: '💝',
  'intl-womens-day': '💐',
  'vn-womens-day': '🌷',
  christmas: '🎄',
};

/** Icon for a special day: holidays by the table above, birthdays 🎂, anything else ✨. */
export const specialIcon = (id) => HOLIDAY_ICONS[id] || (String(id).startsWith('birthday') ? '🎂' : '✨');

/**
 * Occasions that fall on today, in order: day milestones (100, 200, 365, 500, 1000 days) and yearly
 * anniversaries, then birthdays, then holidays (Valentine, Mar 8, Oct 20, Christmas).
 * birthdays: [{ id, name, date }] as accepted by upcomingSpecialDays.
 */
export function todayCelebrations({ startDate, countMode, birthdays = [] }, now) {
  const love = [];
  if (startDate) {
    for (const m of listMilestones(startDate, now, countMode)) {
      if (m.daysLeft !== 0) continue;
      love.push(
        m.kind === 'year'
          ? { kind: 'anniversary', theme: 'love', icon: '💍', title: t('anniversary', { label: m.label, value: m.value }) }
          : { kind: 'milestone', theme: 'love', icon: '💗', title: t('milestone', { label: m.label }) },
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
        title: d.person ? t('birthdayNamed', { name: d.person }) : t('birthday'),
        sub: d.age != null ? t('turning', { age: d.age }) : null,
      });
    } else {
      const known = d.id in HOLIDAY_ICONS;
      holidays.push({
        kind: 'holiday',
        theme: known ? d.id : 'love',
        icon: HOLIDAY_ICONS[d.id] ?? '✨',
        title: known ? t(d.id) : t('holiday', { name: d.name }),
      });
    }
  }
  return [...love, ...births, ...holidays];
}
