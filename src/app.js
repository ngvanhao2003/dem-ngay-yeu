// Giao diện: Thiết lập, Trang chính, Danh sách mốc, Cài đặt. Mọi phép tính ngày gọi qua date-utils.js.
import './fonts/fonts.css';
import './styles.css';
import {
  COUNT_MODES,
  countLoveDays,
  elapsedClock,
  formatClock,
  isValidDateKey,
  listMilestones,
  nextMilestone,
  toDateKey,
  upcomingSpecialDays,
  yearsMonthsDays,
} from './date-utils.js';
import { h } from './dom.js';
import { specialIcon, todayCelebrations } from './celebrate.js';
import { canShowFireworks, launchFireworks } from './fireworks.js';
import { compressImage } from './image.js';
import { getFileAdapter } from './file-adapter.js';
import {
  BackupError,
  backupReminderStatus,
  createBackupFile,
  markBackedUp,
  parseBackup,
  restoreBackup,
  snoozeReminder,
} from './backup.js';
import {
  deletePhoto,
  getAllPhotos,
  loadSettings,
  openPhotoDb,
  photoToDataUrl,
  putPhoto,
  saveSettings,
} from './storage.js';
import { THEME_PRESETS, applyTheme } from './theme.js';
import { navigate } from './transition.js';
import { installEffects, reveal } from './effects.js';

const MODE_LABELS = {
  [COUNT_MODES.DAY1]: {
    title: 'Ngày 1',
    hint: 'Ngày bắt đầu tính là ngày thứ nhất (hôm bắt đầu hiện 1).',
  },
  [COUNT_MODES.DAY0]: {
    title: 'Ngày 0',
    hint: 'Ngày bắt đầu là ngày 0, hôm sau mới là ngày 1.',
  },
};

// Thứ tự màn hình để biết chuyển đi tới (trượt sang trái) hay lùi lại.
const SCREEN_ORDER = ['home', 'milestones', 'settings', 'setup'];

const TABS = [
  { id: 'home', label: 'Trang chính', icon: '♥' },
  { id: 'milestones', label: 'Mốc', icon: '★' },
  { id: 'settings', label: 'Cài đặt', icon: '⚙' },
];

/** 'YYYY-MM-DD' -> 'DD/MM/YYYY' (chỉ đổi chuỗi, không tính ngày). */
function formatKey(key) {
  const [y, m, d] = key.split('-');
  return `${d}/${m}/${y}`;
}

function formatTimestamp(ts) {
  return formatKey(toDateKey(new Date(ts)));
}

function personName(settings, i) {
  return settings.people[i].name.trim() || `Người ${i + 1}`;
}

export async function mountApp(root, deps = {}) {
  const storage = deps.storage ?? globalThis.localStorage;
  const nowFn = deps.now ?? (() => new Date());
  const tickMs = deps.tickMs ?? 1000;

  let db = null;
  let dbError = null;
  try {
    db = deps.db ?? (await openPhotoDb());
  } catch (err) {
    dbError = err;
  }

  let settings = loadSettings(storage);
  let photos = {}; // key -> data URL
  async function loadPhotos() {
    photos = {};
    if (!db) return;
    for (const p of await getAllPhotos(db)) photos[p.key] = photoToDataUrl(p);
  }
  await loadPhotos();

  let screen = settings.startDate ? 'home' : 'setup';
  let live = null; // phần tử cập nhật mỗi giây ở Trang chính
  let renderedKey = toDateKey(nowFn());
  let toastTimer = null;
  let draft = null;
  let lastScreen = null;
  let entering = false; // true khi vừa chuyển sang màn hình khác -> chạy hiệu ứng xuất hiện
  let celebratedKey = null; // ngày đã bắn pháo hoa tự động (mỗi lần mở app, mỗi ngày một lần)
  let fireworks = null;
  let fireworksTimer = null;

  // ------------------------------------------------------------------ hiệu ứng (tắt khi máy bật "giảm chuyển động")
  const motionOK = () =>
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    typeof requestAnimationFrame === 'function' &&
    !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /**
   * Số chạy từ 0 lên. Số thật (el) luôn giữ đúng giá trị; chỉ một lớp phủ aria-hidden chạy số rồi tự gỡ,
   * nên trình đọc màn hình, test và trường hợp app bị ẩn (không có khung hình) đều thấy số đúng.
   */
  function countUp(el, target) {
    if (!motionOK() || target < 2) return;
    requestAnimationFrame((t0) => {
      const box = el.parentNode;
      if (!el.isConnected || !box) return;
      const ghost = h('span', { class: 'count-num count-ghost', 'aria-hidden': 'true' }, '0');
      box.append(ghost);
      el.classList.add('counting');
      const duration = Math.min(1500, 700 + target * 2);
      const step = (t) => {
        const p = Math.min(1, (t - t0) / duration);
        if (p < 1 && ghost.isConnected) {
          ghost.textContent = String(Math.round(target * (1 - Math.pow(1 - p, 3))));
          requestAnimationFrame(step);
        } else {
          ghost.remove();
          el.classList.remove('counting');
        }
      };
      requestAnimationFrame(step);
    });
  }

  /** Tim nhỏ bung ra quanh một phần tử. */
  function heartBurst(anchor, count = 10) {
    if (!motionOK() || !anchor) return;
    for (let i = 0; i < count; i += 1) {
      const angle = (Math.PI * 2 * i) / count + Math.random() * 0.6;
      const dist = 46 + Math.random() * 44;
      const piece = h('span', {
        class: 'burst',
        'aria-hidden': 'true',
        style: `--bx: ${Math.round(Math.cos(angle) * dist)}px; --by: ${Math.round(Math.sin(angle) * dist - 24)}px; --br: ${Math.round(Math.random() * 70 - 35)}deg; --bd: ${Math.round(Math.random() * 120)}ms; --bs: ${(0.7 + Math.random() * 0.7).toFixed(2)}`,
      });
      anchor.append(piece);
      setTimeout(() => piece.remove(), 1500);
    }
  }

  /** Vài trái tim mờ bay lên trong thẻ số ngày (chỉ trang trí). */
  function floatingHearts() {
    const spec = [
      [8, 0, 7, 14], [22, 2.6, 9, 10], [41, 5.1, 8, 16], [63, 1.3, 10, 12], [80, 3.8, 7.5, 18], [92, 6.2, 9, 11],
    ];
    return h(
      'div',
      { class: 'floats', 'aria-hidden': 'true' },
      spec.map(([x, d, t, size]) => h('span', { class: 'float-heart', style: `--x: ${x}%; --d: ${d}s; --t: ${t}s; --s: ${size}px` })),
    );
  }

  // ------------------------------------------------------------------ tiện ích giao diện
  function notify(message) {
    let el = root.querySelector('.toast');
    if (!el) {
      el = h('div', { class: 'toast', role: 'status' });
      root.append(el);
    }
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 3500);
  }

  function dialog({ title, body, confirmText, cancelText }) {
    return new Promise((resolve) => {
      const close = (value) => {
        overlay.remove();
        resolve(value);
      };
      const overlay = h(
        'div',
        { class: 'overlay' },
        h(
          'div',
          { class: 'dialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
          h('h2', {}, title),
          ...[].concat(body).map((line) => h('p', {}, line)),
          h(
            'div',
            { class: 'dialog-actions' },
            cancelText && h('button', { class: 'btn ghost', type: 'button', onClick: () => close(false) }, cancelText),
            h('button', { class: 'btn', type: 'button', onClick: () => close(true) }, confirmText),
          ),
        ),
      );
      root.append(overlay);
      overlay.querySelector('.btn:last-child').focus();
    });
  }

  function avatar(key, name, cls = '') {
    if (photos[key]) return h('img', { class: `avatar ${cls}`, src: photos[key], alt: name });
    return h('div', { class: `avatar placeholder ${cls}`, 'aria-label': name }, (name.trim()[0] || '♥').toUpperCase());
  }

  function persistSettings(next) {
    settings = saveSettings(next, storage);
  }

  function safely(fn) {
    return async (...args) => {
      try {
        await fn(...args);
      } catch (err) {
        notify(err && err.message ? err.message : 'Có lỗi xảy ra');
      }
    };
  }

  // ------------------------------------------------------------------ nhắc sao lưu
  function reminderBanner(now) {
    const status = backupReminderStatus(settings, now);
    if (!status.due) return null;
    const text = status.neverBackedUp
      ? `Bạn chưa sao lưu lần nào (đã dùng ${status.sinceReference} ngày).`
      : `Đã ${status.daysSinceBackup} ngày bạn chưa sao lưu.`;
    return h(
      'div',
      { class: 'banner', role: 'alert' },
      h('p', {}, text, ' Xóa app hoặc icon trên màn hình chính là mất hết dữ liệu.'),
      h(
        'div',
        { class: 'banner-actions' },
        h('button', { class: 'btn small', type: 'button', onClick: safely(doExport) }, 'Sao lưu ngay'),
        h(
          'button',
          {
            class: 'btn small ghost',
            type: 'button',
            onClick: () => {
              settings = snoozeReminder(nowFn(), storage);
              render();
            },
          },
          'Để sau',
        ),
      ),
    );
  }

  // ------------------------------------------------------------------ phần dùng chung cho trang chính và Mốc
  const milestoneIcon = (m) => (m.passed ? '✓' : m.kind === 'year' ? '💍' : '💗');

  function birthdayList() {
    return settings.people
      .map((p, i) => ({ id: `birthday${i + 1}`, name: personName(settings, i), date: p.birthday }))
      .filter((b, i) => settings.people[i].birthday);
  }

  function upcomingSpecial(now) {
    return upcomingSpecialDays(now, { birthdays: birthdayList() });
  }

  // ------------------------------------------------------------------ ngày kỷ niệm, sinh nhật, ngày lễ: pháo hoa theo từng dịp
  function showFireworks(items) {
    clearTimeout(fireworksTimer);
    fireworks?.stop();
    fireworks = launchFireworks(document.body, {
      themes: [...new Set(items.map((i) => i.theme))],
      color: settings.themeColor,
      icon: items[0].icon,
      lines: items.flatMap((i) => [i.title, i.sub ? { text: i.sub, small: true } : null].filter(Boolean)),
    });
  }

  function celebrateBanner(items) {
    if (!items.length) return null;
    return h(
      'section',
      { class: `celebrate theme-${items[0].theme}` },
      h('span', { class: 'celebrate-icon', 'aria-hidden': 'true' }, items[0].icon),
      h(
        'div',
        { class: 'celebrate-body' },
        items.map((i) => h('p', {}, h('strong', {}, i.title), i.sub ? h('span', { class: 'sub' }, i.sub) : null)),
        canShowFireworks()
          ? h('button', { class: 'fire-btn', type: 'button', onClick: () => showFireworks(items) }, 'Bắn pháo hoa lần nữa 🎆')
          : null,
      ),
    );
  }

  /** Thanh tiến độ từ mốc vừa qua (hoặc ngày bắt đầu) tới mốc kế tiếp. */
  function progressBar(start, now, mode, next) {
    const passed = listMilestones(start, now, mode)
      .filter((m) => m.passed)
      .sort((a, b) => b.daysLeft - a.daysLeft)[0];
    const done = passed ? -passed.daysLeft : Math.max(0, countLoveDays(start, now, 'day0'));
    const span = done + next.daysLeft;
    const pct = span > 0 ? Math.min(100, Math.round((done / span) * 100)) : 100;
    return h(
      'div',
      { class: 'progress-wrap' },
      h(
        'div',
        {
          class: 'progress',
          role: 'progressbar',
          'aria-label': `Tiến độ tới mốc ${next.label}`,
          'aria-valuemin': '0',
          'aria-valuemax': '100',
          'aria-valuenow': String(pct),
        },
        h('span', { class: 'progress-fill', style: `width: ${pct}%` }),
      ),
      h('div', { class: 'progress-meta' }, h('span', {}, passed ? `Từ mốc ${passed.label}` : 'Từ ngày bắt đầu'), h('span', {}, `${pct}%`)),
    );
  }

  // ------------------------------------------------------------------ Trang chính
  function homeScreen(now) {
    const start = settings.startDate;
    const mode = settings.countMode;
    const count = countLoveDays(start, now, mode);
    const future = count < 0;
    const ymd = yearsMonthsDays(start, now);
    const clock = elapsedClock(start, now);

    const shown = future ? -count : count;
    const countEl = h('span', { class: 'count-num' }, String(shown));
    if (entering) countUp(countEl, shown);
    const clockEl = h('p', { class: 'clock', 'aria-label': 'Đồng hồ giờ phút giây' }, formatClock(clock));
    live = { clockEl, countEl };

    const next = future ? null : nextMilestone(start, now, mode);
    const heartEl = h('span', { class: 'heart', 'aria-hidden': 'true', onClick: () => heartBurst(heartEl, 12) }, '♥');

    // Đúng ngày kỷ niệm, sinh nhật hoặc ngày lễ: hiện lời chúc và tự bắn pháo hoa một lần.
    const celebrations = todayCelebrations({ startDate: start, countMode: mode, birthdays: birthdayList() }, now);
    if (celebrations.length && celebratedKey !== renderedKey) {
      celebratedKey = renderedKey;
      clearTimeout(fireworksTimer);
      fireworksTimer = setTimeout(() => showFireworks(celebrations), 700);
    }
    const parts = [];
    if (ymd) {
      if (ymd.years) parts.push(`${ymd.years} năm`);
      if (ymd.months) parts.push(`${ymd.months} tháng`);
      if (ymd.days || parts.length === 0) parts.push(`${ymd.days} ngày`);
    }

    return h(
      'main',
      { class: 'screen home' },
      reminderBanner(now),
      celebrateBanner(celebrations),
      h(
        'section',
        { class: 'couple' },
        h('div', { class: 'person' }, avatar('avatar1', personName(settings, 0)), h('span', {}, personName(settings, 0))),
        heartEl,
        h('div', { class: 'person' }, avatar('avatar2', personName(settings, 1)), h('span', {}, personName(settings, 1))),
      ),
      h(
        'section',
        { class: 'counter' },
        floatingHearts(),
        future ? h('p', { class: 'caption' }, 'Còn lại tới ngày bắt đầu') : h('p', { class: 'caption' }, 'Chúng mình đã yêu nhau'),
        h('div', { class: 'count' }, h('span', { class: 'count-box' }, countEl), h('span', { class: 'count-unit' }, 'ngày')),
        ymd ? h('p', { class: 'ymd' }, parts.join(' ')) : null,
        clockEl,
        h('p', { class: 'caption small' }, future ? 'giờ phút giây của hôm nay' : 'giờ phút giây trôi qua trong hôm nay'),
        h(
          'p',
          { class: 'since' },
          `Bắt đầu từ ${formatKey(start)} · đếm kiểu ${MODE_LABELS[mode].title.toLowerCase()}`,
        ),
      ),
      next
        ? h(
            'section',
            { class: 'card next' },
            h('h2', {}, 'Mốc kế tiếp'),
            h('p', { class: 'next-title' }, next.label),
            h('p', { class: 'next-left' }, next.daysLeft === 0 ? 'Chính là hôm nay!' : `Còn ${next.daysLeft} ngày · ${formatKey(next.dateKey)}`),
            progressBar(start, now, mode, next),
          )
        : null,
      specialCard(now),
    );
  }

  function specialCard(now) {
    const d = upcomingSpecial(now)[0];
    if (!d) return null;
    return h(
      'section',
      { class: 'card special' },
      h('span', { class: 'special-icon', 'aria-hidden': 'true' }, specialIcon(d.id)),
      h(
        'div',
        { class: 'special-body' },
        h('p', { class: 'special-label' }, 'Sắp tới'),
        h('strong', {}, d.name),
        h('span', { class: 'sub' }, `${formatKey(d.dateKey)}${d.age != null ? ` · tròn ${d.age} tuổi` : ''}`),
      ),
      h('span', { class: 'badge pill' }, d.daysLeft === 0 ? 'Hôm nay!' : `còn ${d.daysLeft} ngày`),
    );
  }

  // ------------------------------------------------------------------ Danh sách mốc
  function milestonesScreen(now) {
    const start = settings.startDate;
    const mode = settings.countMode;
    const items = listMilestones(start, now, mode);
    const future = countLoveDays(start, now, mode) < 0;
    const next = items.find((m) => m.daysLeft >= 0);
    const upcomingFixed = upcomingSpecial(now);

    const milestoneRow = (m) =>
      h(
        'li',
        { class: `row${m.passed ? ' passed' : ''}${m === next ? ' next' : ''}` },
        h('span', { class: 'row-icon', 'aria-hidden': 'true' }, milestoneIcon(m)),
        h('div', { class: 'row-body' }, h('strong', {}, m.label), h('span', { class: 'sub' }, formatKey(m.dateKey))),
        h('span', { class: 'badge pill' }, m.passed ? '✓ đã qua' : m.daysLeft === 0 ? 'Hôm nay!' : `còn ${m.daysLeft} ngày`),
      );

    return h(
      'main',
      { class: 'screen list' },
      h('h1', {}, 'Mốc kỷ niệm'),
      future ? h('p', { class: 'note' }, 'Ngày bắt đầu còn ở tương lai nên các mốc bên dưới chưa tới.') : null,
      next
        ? h(
            'section',
            { class: 'card next' },
            h('h2', {}, 'Đếm ngược tới mốc kế tiếp'),
            h('p', { class: 'next-title' }, next.label),
            h('p', { class: 'next-left' }, next.daysLeft === 0 ? 'Chính là hôm nay!' : `Còn ${next.daysLeft} ngày`),
            h('p', { class: 'sub' }, formatKey(next.dateKey)),
            progressBar(start, now, mode, next),
          )
        : null,
      h('ul', { class: 'rows timeline' }, items.map(milestoneRow)),
      h('h1', { class: 'spaced' }, 'Ngày đặc biệt'),
      h(
        'ul',
        { class: 'rows' },
        upcomingFixed.map((d) =>
          h(
            'li',
            { class: 'row' },
            h('span', { class: 'row-icon', 'aria-hidden': 'true' }, specialIcon(d.id)),
            h(
              'div',
              { class: 'row-body' },
              h('strong', {}, d.name),
              h('span', { class: 'sub' }, `${formatKey(d.dateKey)}${d.age != null ? ` · tròn ${d.age} tuổi` : ''}`),
            ),
            h('span', { class: 'badge pill' }, d.daysLeft === 0 ? 'Hôm nay!' : `còn ${d.daysLeft} ngày`),
          ),
        ),
      ),
    );
  }

  // ------------------------------------------------------------------ Thiết lập
  function startSetup() {
    draft = {
      startDate: settings.startDate ?? '',
      people: settings.people.map((p) => ({ ...p })),
      avatars: {}, // key -> bản ghi mới | null (xóa)
      error: '',
    };
    go('setup');
  }

  /** Chuyển sang màn `next` có hiệu ứng (xem transition.js). */
  function go(next) {
    const dir = Math.sign(SCREEN_ORDER.indexOf(next) - SCREEN_ORDER.indexOf(screen));
    navigate(() => {
      screen = next;
      render();
      window.scrollTo?.(0, 0);
    }, dir);
  }

  function avatarPicker(key, i) {
    const preview = h('div', { class: 'avatar-slot' });
    const paint = () => {
      const rec = draft.avatars[key];
      preview.replaceChildren();
      const name = draft.people[i].name || `Người ${i + 1}`;
      if (rec) preview.append(h('img', { class: 'avatar big', src: photoToDataUrl(rec), alt: name }));
      else if (rec === undefined && photos[key]) preview.append(h('img', { class: 'avatar big', src: photos[key], alt: name }));
      else preview.append(h('div', { class: 'avatar big placeholder' }, (name.trim()[0] || '♥').toUpperCase()));
    };
    paint();
    const input = h('input', {
      type: 'file',
      accept: 'image/*',
      class: 'file',
      id: `file-${key}`,
      onChange: safely(async () => {
        const file = input.files && input.files[0];
        if (!file) return;
        draft.avatars[key] = await compressImage(file, key);
        paint();
      }),
    });
    return h(
      'div',
      { class: 'avatar-picker' },
      preview,
      h(
        'div',
        { class: 'avatar-actions' },
        h('label', { class: 'btn small', for: `file-${key}` }, 'Chọn ảnh'),
        input,
        h(
          'button',
          {
            class: 'btn small ghost',
            type: 'button',
            onClick: () => {
              draft.avatars[key] = null;
              input.value = '';
              paint();
            },
          },
          'Bỏ ảnh',
        ),
      ),
    );
  }

  function setupScreen() {
    const hasData = Boolean(settings.startDate);
    const errorEl = h('p', { class: 'error', role: 'alert' }, draft.error);

    const person = (i) =>
      h(
        'fieldset',
        { class: 'card person-form' },
        h('legend', {}, `Người thứ ${i + 1}`),
        avatarPicker(`avatar${i + 1}`, i),
        h(
          'label',
          { class: 'field' },
          h('span', {}, 'Tên'),
          h('input', {
            type: 'text',
            maxLength: 40,
            value: draft.people[i].name,
            placeholder: i === 0 ? 'Tên của bạn' : 'Tên người ấy',
            autocomplete: 'off',
            onInput: (e) => {
              draft.people[i].name = e.target.value;
            },
          }),
        ),
        h(
          'label',
          { class: 'field' },
          h('span', {}, 'Sinh nhật (không bắt buộc)'),
          h('input', {
            type: 'date',
            value: draft.people[i].birthday,
            onChange: (e) => {
              draft.people[i].birthday = e.target.value;
            },
          }),
        ),
      );

    return h(
      'main',
      { class: 'screen setup' },
      h('h1', {}, hasData ? 'Sửa thông tin' : 'Chào mừng!'),
      !hasData ? h('p', { class: 'note' }, 'Điền ngày bắt đầu yêu nhau để app đếm giúp bạn. Mọi thứ chỉ lưu trên máy này.') : null,
      h(
        'form',
        {
          noValidate: true,
          onSubmit: safely(async (e) => {
            e.preventDefault();
            await saveSetup(errorEl);
          }),
        },
        h(
          'label',
          { class: 'field big' },
          h('span', {}, 'Ngày bắt đầu yêu nhau'),
          h('input', {
            type: 'date',
            name: 'startDate',
            required: true,
            value: draft.startDate,
            onChange: (e) => {
              draft.startDate = e.target.value;
            },
          }),
        ),
        person(0),
        person(1),
        errorEl,
        h(
          'div',
          { class: 'form-actions' },
          hasData
            ? h('button', { class: 'btn ghost', type: 'button', onClick: () => { draft = null; go('settings'); } }, 'Hủy')
            : null,
          h('button', { class: 'btn', type: 'submit' }, 'Lưu'),
        ),
      ),
    );
  }

  async function saveSetup(errorEl) {
    if (!isValidDateKey(draft.startDate)) {
      draft.error = 'Hãy chọn ngày bắt đầu hợp lệ.';
      errorEl.textContent = draft.error;
      return;
    }
    if (!db && Object.keys(draft.avatars).length) {
      draft.error = 'Trình duyệt không cho lưu ảnh (IndexedDB bị chặn).';
      errorEl.textContent = draft.error;
      return;
    }
    const now = nowFn();
    for (const [key, rec] of Object.entries(draft.avatars)) {
      if (rec === null) await deletePhoto(db, key);
      else await putPhoto(db, rec);
    }
    persistSettings({
      ...settings,
      startDate: draft.startDate,
      people: draft.people.map((p) => ({ name: p.name.trim(), birthday: p.birthday })),
      createdAt: settings.createdAt ?? now.getTime(),
    });
    await loadPhotos();
    draft = null;
    go('home');
  }

  // ------------------------------------------------------------------ Cài đặt
  async function setBackground(file) {
    if (!db) throw new Error('Trình duyệt không cho lưu ảnh (IndexedDB bị chặn).');
    await putPhoto(db, await compressImage(file, 'background'));
    await loadPhotos();
    render();
  }

  function settingsScreen(now) {
    const status = backupReminderStatus(settings, now);
    const lastBackup = settings.lastBackupAt == null ? 'Chưa sao lưu lần nào' : `Lần gần nhất: ${formatTimestamp(settings.lastBackupAt)}`;
    const bgInput = h('input', {
      type: 'file',
      accept: 'image/*',
      class: 'file',
      id: 'file-background',
      onChange: safely(async () => {
        const file = bgInput.files && bgInput.files[0];
        if (file) await setBackground(file);
      }),
    });

    return h(
      'main',
      { class: 'screen settings' },
      h('h1', {}, 'Cài đặt'),
      dbError ? h('p', { class: 'error' }, 'Trình duyệt chặn IndexedDB nên không lưu được ảnh.') : null,
      h(
        'section',
        { class: 'card' },
        h('h2', {}, 'Cách đếm ngày'),
        ...Object.values(COUNT_MODES).map((mode) =>
          h(
            'label',
            { class: 'choice' },
            h('input', {
              type: 'radio',
              name: 'countMode',
              value: mode,
              checked: settings.countMode === mode,
              onChange: () => {
                persistSettings({ ...settings, countMode: mode });
                render();
              },
            }),
            h('span', {}, h('strong', {}, MODE_LABELS[mode].title), h('span', { class: 'sub' }, MODE_LABELS[mode].hint)),
          ),
        ),
      ),
      h(
        'section',
        { class: 'card' },
        h('h2', {}, 'Màu chủ đề'),
        h(
          'div',
          { class: 'swatches' },
          THEME_PRESETS.map((p) =>
            h('button', {
              class: `swatch${settings.themeColor === p.color ? ' selected' : ''}`,
              type: 'button',
              style: `background:${p.color}`,
              'aria-label': p.name,
              'aria-pressed': String(settings.themeColor === p.color),
              onClick: () => {
                persistSettings({ ...settings, themeColor: p.color });
                render();
              },
            }),
          ),
          h(
            'label',
            { class: 'swatch custom', title: 'Chọn màu khác' },
            h('input', {
              type: 'color',
              value: settings.themeColor,
              'aria-label': 'Chọn màu khác',
              onChange: (e) => {
                persistSettings({ ...settings, themeColor: e.target.value });
                render();
              },
            }),
          ),
        ),
      ),
      h(
        'section',
        { class: 'card' },
        h('h2', {}, 'Ảnh nền'),
        photos.background ? h('img', { class: 'bg-preview', src: photos.background, alt: 'Ảnh nền hiện tại' }) : h('p', { class: 'sub' }, 'Chưa chọn ảnh nền.'),
        h(
          'div',
          { class: 'row-actions' },
          h('label', { class: 'btn small', for: 'file-background' }, 'Chọn ảnh'),
          bgInput,
          photos.background
            ? h(
                'button',
                {
                  class: 'btn small ghost',
                  type: 'button',
                  onClick: safely(async () => {
                    await deletePhoto(db, 'background');
                    await loadPhotos();
                    render();
                  }),
                },
                'Bỏ ảnh nền',
              )
            : null,
        ),
      ),
      h(
        'section',
        { class: 'card' },
        h('h2', {}, 'Thông tin cặp đôi'),
        h('p', { class: 'sub' }, `Bắt đầu: ${formatKey(settings.startDate)} · ${personName(settings, 0)} & ${personName(settings, 1)}`),
        h('button', { class: 'btn small', type: 'button', onClick: startSetup }, 'Sửa thông tin'),
      ),
      h(
        'section',
        { class: 'card' },
        h('h2', {}, 'Sao lưu & khôi phục'),
        h('p', { class: 'sub' }, 'Dữ liệu chỉ nằm trên máy này. Xóa app hoặc icon trên màn hình chính là mất hết, nên hãy sao lưu ra 1 file và cất ở nơi an toàn.'),
        h('p', { class: status.due ? 'error' : 'sub' }, lastBackup),
        h(
          'div',
          { class: 'row-actions' },
          h('button', { class: 'btn small', type: 'button', onClick: safely(doExport) }, 'Sao lưu ra file'),
          h('button', { class: 'btn small ghost', type: 'button', onClick: safely(doImport) }, 'Khôi phục từ file'),
        ),
      ),
    );
  }

  // ------------------------------------------------------------------ sao lưu / khôi phục
  async function doExport() {
    if (!db) throw new Error('Không đọc được ảnh nên chưa sao lưu được (IndexedDB bị chặn).');
    const now = nowFn();
    const { filename, text } = await createBackupFile(db, now, storage);
    const result = await getFileAdapter().saveTextFile({ filename, text, mime: 'application/json' });
    if (!result.saved) {
      notify('Đã hủy, chưa có file sao lưu nào.');
      return;
    }
    settings = markBackedUp(now, storage);
    notify('Đã tạo file sao lưu.');
    render();
  }

  async function doImport() {
    if (!db) throw new Error('Không ghi được ảnh nên chưa khôi phục được (IndexedDB bị chặn).');
    const picked = await getFileAdapter().pickTextFile();
    if (!picked) return;
    let parsed;
    try {
      parsed = parseBackup(picked.text);
    } catch (err) {
      if (err instanceof BackupError) {
        await dialog({
          title: 'Không dùng được file này',
          body: [err.message, 'Dữ liệu hiện tại trên máy vẫn được giữ nguyên.'],
          confirmText: 'Đã hiểu',
        });
        return;
      }
      throw err;
    }
    const info = [
      `File sao lưu ngày ${formatTimestamp(Date.parse(parsed.exportedAt))}: bắt đầu ${parsed.settings.startDate ? formatKey(parsed.settings.startDate) : 'chưa đặt'}, ${parsed.photos.length} ảnh.`,
      'Khôi phục sẽ GHI ĐÈ toàn bộ dữ liệu hiện tại trên máy này (ngày, tên, ảnh, cài đặt).',
    ];
    const ok = await dialog({ title: 'Khôi phục dữ liệu?', body: info, confirmText: 'Ghi đè', cancelText: 'Hủy' });
    if (!ok) return;
    settings = await restoreBackup(db, parsed, nowFn(), storage);
    await loadPhotos();
    draft = null;
    screen = settings.startDate ? 'home' : 'setup';
    render();
    notify('Đã khôi phục dữ liệu.');
  }

  // ------------------------------------------------------------------ khung chung và vòng cập nhật
  function render() {
    const now = nowFn();
    renderedKey = toDateKey(now);
    live = null;
    const keep = root.querySelector('.toast');
    root.replaceChildren();
    root.className = 'app';
    applyTheme(root, settings.themeColor);
    // Gán cả lên <html> để nền trang và dải thanh trạng thái (nằm ngoài .app) cũng đổi theo màu chủ đề.
    if (root.ownerDocument?.documentElement) applyTheme(root.ownerDocument.documentElement, settings.themeColor);
    root.style.backgroundImage = photos.background ? `url("${photos.background}")` : '';
    root.classList.toggle('has-bg', Boolean(photos.background));

    if (screen !== 'setup' && !settings.startDate) screen = 'setup';
    if (screen === 'setup' && !draft) {
      draft = { startDate: settings.startDate ?? '', people: settings.people.map((p) => ({ ...p })), avatars: {}, error: '' };
    }
    entering = screen !== lastScreen;
    lastScreen = screen;
    root.classList.toggle('entering', entering);

    let body;
    if (screen === 'home') body = homeScreen(now);
    else if (screen === 'milestones') body = milestonesScreen(now);
    else if (screen === 'settings') body = settingsScreen(now);
    else body = setupScreen();
    root.append(body);

    if (screen !== 'setup') {
      root.append(
        h(
          'nav',
          { class: 'tabs', 'aria-label': 'Điều hướng' },
          TABS.map((t) =>
            h(
              'button',
              {
                class: `tab${screen === t.id ? ' active' : ''}`,
                type: 'button',
                'aria-current': screen === t.id ? 'page' : null,
                onClick: () => go(t.id),
              },
              screen === t.id ? h('span', { class: 'tab-pill', 'aria-hidden': 'true' }) : null,
              h('span', { class: 'tab-icon', 'aria-hidden': 'true' }, t.icon),
              t.label,
            ),
          ),
        ),
      );
    }
    if (keep) root.append(keep);
    if (entering) reveal(root);
  }

  /** Mỗi giây: đổi ngày (qua 0h giờ địa phương) thì vẽ lại cả màn hình, không thì chỉ chạy đồng hồ. */
  function tick() {
    const now = nowFn();
    if (toDateKey(now) !== renderedKey) {
      render();
      return;
    }
    if (live && settings.startDate) {
      live.clockEl.textContent = formatClock(elapsedClock(settings.startDate, now));
    }
  }

  const onVisible = () => {
    if (document.visibilityState === 'visible') tick();
  };
  const timer = setInterval(tick, tickMs);
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('pageshow', onVisible);

  installEffects(root.ownerDocument);
  render();

  return {
    render,
    tick,
    destroy() {
      clearInterval(timer);
      clearTimeout(fireworksTimer);
      fireworks?.stop();
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('pageshow', onVisible);
    },
  };
}

const root = typeof document !== 'undefined' ? document.getElementById('app') : null;
if (root) mountApp(root);
