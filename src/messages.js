// UI text for the app screens (src/app.js), in English and Vietnamese.
// Domain text (milestone labels, special days, celebrations, theme names, error messages) lives in its own module.
import { getLanguage, translator } from './i18n.js';

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

export const t = translator({
  en: {
    appName: 'Love Days',
    someoneN: ({ n }) => `Person ${n}`,
    genericError: 'Something went wrong',

    // Count modes
    modeDay1: 'Day 1',
    modeDay1Hint: 'The start date counts as day one (it shows 1 on the first day).',
    modeDay0: 'Day 0',
    modeDay0Hint: 'The start date is day 0; the next day is day 1.',

    // Navigation
    tabHome: 'Home',
    tabMilestones: 'Milestones',
    tabSettings: 'Settings',
    navLabel: 'Navigation',

    // Backup reminder
    neverBackedUp: ({ days }) => `You haven't made a backup yet (${plural(days, 'day', 'days')} of use).`,
    daysSinceBackup: ({ days }) => `It's been ${plural(days, 'day', 'days')} since your last backup.`,
    dataLossWarning: 'Deleting the app or its home-screen icon erases all data.',
    backupNow: 'Back up now',
    later: 'Later',

    // Celebration
    fireworksAgain: 'Fireworks again 🎆',

    // Progress
    progressTo: ({ label }) => `Progress to ${label}`,
    fromMilestone: ({ label }) => `Since the ${label} milestone`,
    fromStart: 'Since the start',

    // Home
    clockLabel: 'Hours, minutes and seconds clock',
    untilStart: 'Days until we start',
    togetherFor: "We've been in love for",
    daysUnit: ({ n }) => (n === 1 ? 'day' : 'days'),
    years: ({ n }) => plural(n, 'year', 'years'),
    months: ({ n }) => plural(n, 'month', 'months'),
    days: ({ n }) => plural(n, 'day', 'days'),
    clockCaptionFuture: 'hours, minutes, seconds of today',
    clockCaption: 'hours, minutes, seconds so far today',
    since: ({ date, mode }) => `Since ${date} · counting from ${mode}`,
    nextMilestone: 'Next milestone',
    today: "It's today!",
    leftWithDate: ({ n, date }) => `${plural(n, 'day', 'days')} left · ${date}`,
    left: ({ n }) => `${plural(n, 'day', 'days')} left`,
    upcoming: 'Coming up',
    turning: ({ age }) => ` · turning ${age}`,
    badgeToday: 'Today!',
    badgeLeft: ({ n }) => `in ${plural(n, 'day', 'days')}`,
    badgePassed: '✓ passed',

    // Milestones
    milestonesTitle: 'Milestones',
    futureNote: 'The start date is still in the future, so none of these milestones have arrived yet.',
    countdownNext: 'Countdown to the next milestone',
    specialDays: 'Special days',

    // Setup
    choosePhoto: 'Choose photo',
    removePhoto: 'Remove photo',
    personN: ({ n }) => `Person ${n}`,
    name: 'Name',
    yourName: 'Your name',
    partnerName: "Your partner's name",
    birthdayOptional: 'Birthday (optional)',
    editInfo: 'Edit details',
    welcome: 'Welcome!',
    welcomeNote: 'Enter the day you started dating and the app will count for you. Everything stays on this device.',
    startDate: 'The day we started dating',
    cancel: 'Cancel',
    save: 'Save',
    invalidStart: 'Please choose a valid start date.',
    photosBlocked: "This browser won't let the app store photos (IndexedDB is blocked).",

    // Settings
    neverBackup: 'No backup yet',
    lastBackup: ({ date }) => `Last backup: ${date}`,
    settingsTitle: 'Settings',
    photosBlockedNote: 'The browser blocks IndexedDB, so photos cannot be saved.',
    language: 'Language',
    countMode: 'How to count days',
    themeColor: 'Theme color',
    otherColor: 'Pick another color',
    background: 'Background photo',
    currentBackground: 'Current background photo',
    noBackground: 'No background photo yet.',
    removeBackground: 'Remove background',
    coupleInfo: 'About the two of you',
    coupleSummary: ({ date, a, b }) => `Started ${date} · ${a} & ${b}`,
    backupTitle: 'Backup & restore',
    backupNote: 'Your data lives only on this device. Deleting the app or its home-screen icon erases everything, so back it up to a file and keep it somewhere safe.',
    backupToFile: 'Back up to a file',
    restoreFromFile: 'Restore from a file',

    // Backup / restore flow
    exportBlocked: "Photos can't be read, so a backup can't be made (IndexedDB is blocked).",
    exportCancelled: 'Cancelled, no backup file was created.',
    exportDone: 'Backup file created.',
    importBlocked: "Photos can't be written, so a backup can't be restored (IndexedDB is blocked).",
    badFileTitle: "This file can't be used",
    dataKept: 'The data currently on this device has not been changed.',
    gotIt: 'Got it',
    backupInfo: ({ date, start, photos }) =>
      `Backup from ${date}: start date ${start}, ${plural(photos, 'photo', 'photos')}.`,
    notSet: 'not set',
    overwriteWarning: 'Restoring will OVERWRITE all current data on this device (dates, names, photos, settings).',
    restoreTitle: 'Restore data?',
    overwrite: 'Overwrite',
    restored: 'Data restored.',
  },
  vi: {
    appName: 'Love Days',
    someoneN: ({ n }) => `Người ${n}`,
    genericError: 'Có lỗi xảy ra',

    modeDay1: 'Ngày 1',
    modeDay1Hint: 'Ngày bắt đầu tính là ngày thứ nhất (hôm bắt đầu hiện 1).',
    modeDay0: 'Ngày 0',
    modeDay0Hint: 'Ngày bắt đầu là ngày 0, hôm sau mới là ngày 1.',

    tabHome: 'Trang chính',
    tabMilestones: 'Mốc',
    tabSettings: 'Cài đặt',
    navLabel: 'Điều hướng',

    neverBackedUp: ({ days }) => `Bạn chưa sao lưu lần nào (đã dùng ${days} ngày).`,
    daysSinceBackup: ({ days }) => `Đã ${days} ngày bạn chưa sao lưu.`,
    dataLossWarning: 'Xóa app hoặc icon trên màn hình chính là mất hết dữ liệu.',
    backupNow: 'Sao lưu ngay',
    later: 'Để sau',

    fireworksAgain: 'Bắn pháo hoa lần nữa 🎆',

    progressTo: ({ label }) => `Tiến độ tới mốc ${label}`,
    fromMilestone: ({ label }) => `Từ mốc ${label}`,
    fromStart: 'Từ ngày bắt đầu',

    clockLabel: 'Đồng hồ giờ phút giây',
    untilStart: 'Còn lại tới ngày bắt đầu',
    togetherFor: 'Chúng mình đã yêu nhau',
    daysUnit: () => 'ngày',
    years: ({ n }) => `${n} năm`,
    months: ({ n }) => `${n} tháng`,
    days: ({ n }) => `${n} ngày`,
    clockCaptionFuture: 'giờ phút giây của hôm nay',
    clockCaption: 'giờ phút giây trôi qua trong hôm nay',
    since: ({ date, mode }) => `Bắt đầu từ ${date} · đếm kiểu ${mode}`,
    nextMilestone: 'Mốc kế tiếp',
    today: 'Chính là hôm nay!',
    leftWithDate: ({ n, date }) => `Còn ${n} ngày · ${date}`,
    left: ({ n }) => `Còn ${n} ngày`,
    upcoming: 'Sắp tới',
    turning: ({ age }) => ` · tròn ${age} tuổi`,
    badgeToday: 'Hôm nay!',
    badgeLeft: ({ n }) => `còn ${n} ngày`,
    badgePassed: '✓ đã qua',

    milestonesTitle: 'Mốc kỷ niệm',
    futureNote: 'Ngày bắt đầu còn ở tương lai nên các mốc bên dưới chưa tới.',
    countdownNext: 'Đếm ngược tới mốc kế tiếp',
    specialDays: 'Ngày đặc biệt',

    choosePhoto: 'Chọn ảnh',
    removePhoto: 'Bỏ ảnh',
    personN: ({ n }) => `Người thứ ${n}`,
    name: 'Tên',
    yourName: 'Tên của bạn',
    partnerName: 'Tên người ấy',
    birthdayOptional: 'Sinh nhật (không bắt buộc)',
    editInfo: 'Sửa thông tin',
    welcome: 'Chào mừng!',
    welcomeNote: 'Điền ngày bắt đầu yêu nhau để app đếm giúp bạn. Mọi thứ chỉ lưu trên máy này.',
    startDate: 'Ngày bắt đầu yêu nhau',
    cancel: 'Hủy',
    save: 'Lưu',
    invalidStart: 'Hãy chọn ngày bắt đầu hợp lệ.',
    photosBlocked: 'Trình duyệt không cho lưu ảnh (IndexedDB bị chặn).',

    neverBackup: 'Chưa sao lưu lần nào',
    lastBackup: ({ date }) => `Lần gần nhất: ${date}`,
    settingsTitle: 'Cài đặt',
    photosBlockedNote: 'Trình duyệt chặn IndexedDB nên không lưu được ảnh.',
    language: 'Ngôn ngữ',
    countMode: 'Cách đếm ngày',
    themeColor: 'Màu chủ đề',
    otherColor: 'Chọn màu khác',
    background: 'Ảnh nền',
    currentBackground: 'Ảnh nền hiện tại',
    noBackground: 'Chưa chọn ảnh nền.',
    removeBackground: 'Bỏ ảnh nền',
    coupleInfo: 'Thông tin cặp đôi',
    coupleSummary: ({ date, a, b }) => `Bắt đầu: ${date} · ${a} & ${b}`,
    backupTitle: 'Sao lưu & khôi phục',
    backupNote: 'Dữ liệu chỉ nằm trên máy này. Xóa app hoặc icon trên màn hình chính là mất hết, nên hãy sao lưu ra 1 file và cất ở nơi an toàn.',
    backupToFile: 'Sao lưu ra file',
    restoreFromFile: 'Khôi phục từ file',

    exportBlocked: 'Không đọc được ảnh nên chưa sao lưu được (IndexedDB bị chặn).',
    exportCancelled: 'Đã hủy, chưa có file sao lưu nào.',
    exportDone: 'Đã tạo file sao lưu.',
    importBlocked: 'Không ghi được ảnh nên chưa khôi phục được (IndexedDB bị chặn).',
    badFileTitle: 'Không dùng được file này',
    dataKept: 'Dữ liệu hiện tại trên máy vẫn được giữ nguyên.',
    gotIt: 'Đã hiểu',
    backupInfo: ({ date, start, photos }) => `File sao lưu ngày ${date}: bắt đầu ${start}, ${photos} ảnh.`,
    notSet: 'chưa đặt',
    overwriteWarning: 'Khôi phục sẽ GHI ĐÈ toàn bộ dữ liệu hiện tại trên máy này (ngày, tên, ảnh, cài đặt).',
    restoreTitle: 'Khôi phục dữ liệu?',
    overwrite: 'Ghi đè',
    restored: 'Đã khôi phục dữ liệu.',
  },
});

const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** 'YYYY-MM-DD' -> '14 Feb 2024' (English) or '14/02/2024' (Vietnamese). String work only, no time zones. */
export function formatKey(key) {
  const [y, m, d] = key.split('-');
  if (getLanguage() === 'en') return `${Number(d)} ${MONTHS_EN[Number(m) - 1]} ${y}`;
  return `${d}/${m}/${y}`;
}
