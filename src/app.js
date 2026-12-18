// UI: Setup, Home, Milestones and Settings screens. All date math goes through date-utils.js;
// all UI text goes through messages.js (English / Vietnamese, switchable in Settings).
import './fonts/fonts.css';
import './styles.css';
import './language-switch.css';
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
import { LANGUAGES, getLanguage, loadLanguage, setLanguage } from './i18n.js';
import { formatKey, t } from './messages.js';

// Count-mode labels, translated when read.
const MODE_LABELS = {
  [COUNT_MODES.DAY1]: { title: () => t('modeDay1'), hint: () => t('modeDay1Hint') },
  [COUNT_MODES.DAY0]: { title: () => t('modeDay0'), hint: () => t('modeDay0Hint') },
};

// Screen order, to tell whether a transition goes forward (slides left) or back.
const SCREEN_ORDER = ['home', 'milestones', 'settings', 'setup'];

const TABS = [
  { id: 'home', label: () => t('tabHome'), icon: '♥' },
  { id: 'milestones', label: () => t('tabMilestones'), icon: '★' },
  { id: 'settings', label: () => t('tabSettings'), icon: '⚙' },
];

function formatTimestamp(ts) {
  return formatKey(toDateKey(new Date(ts)));
}

function personName(settings, i) {
  return settings.people[i].name.trim() || t('someoneN', { n: i + 1 });
}

export async function mountApp(root, deps = {}) {
  const storage = deps.storage ?? globalThis.localStorage;
  const nowFn = deps.now ?? (() => new Date());
  const tickMs = deps.tickMs ?? 1000;
  loadLanguage({ storage, nav: deps.navigator });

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
  let live = null; // elements on Home that update every second
  let renderedKey = toDateKey(nowFn());
  let toastTimer = null;
  let draft = null;
  let lastScreen = null;
  let entering = false; // true right after switching screens -> run the enter animations
  let celebratedKey = null; // day fireworks already auto-launched (once per app launch per day)
  let fireworks = null;
  let fireworksTimer = null;

  // ------------------------------------------------------------------ effects (off when the device asks for reduced motion)
  const motionOK = () =>
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    typeof requestAnimationFrame === 'function' &&
    !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /**
   * Count up from 0. The real number (el) always holds the right value; only an aria-hidden overlay animates
   * and then removes itself, so screen readers, tests and a hidden app (no animation frames) see the right number.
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

  /** Small hearts bursting out around an element. */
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

  /** A few faint hearts floating up inside the day-count card (decoration only). */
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

  // ------------------------------------------------------------------ UI helpers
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

  /** English / Vietnamese segmented switch. Changing it re-renders the whole app in the new language. */
  function languageSwitch(cls) {
    const current = getLanguage();
    return h(
      'div',
      { class: `lang ${cls}`, role: 'group', 'aria-label': t('language') },
      Object.entries(LANGUAGES).map(([code, label]) =>
        h(
          'button',
          {
            class: `lang-btn${current === code ? ' active' : ''}`,
            type: 'button',
            lang: code,
            'aria-pressed': String(current === code),
            onClick: () => {
              if (getLanguage() === code) return;
              setLanguage(code, { storage });
              render();
            },
          },
          label,
        ),
      ),
    );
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
        notify(err && err.message ? err.message : t('genericError'));
      }
    };
  }

  // ------------------------------------------------------------------ backup reminder
  function reminderBanner(now) {
    const status = backupReminderStatus(settings, now);
    if (!status.due) return null;
    const text = status.neverBackedUp
      ? t('neverBackedUp', { days: status.sinceReference })
      : t('daysSinceBackup', { days: status.daysSinceBackup });
    return h(
      'div',
      { class: 'banner', role: 'alert' },
      h('p', {}, text, ' ', t('dataLossWarning')),
      h(
        'div',
        { class: 'banner-actions' },
        h('button', { class: 'btn small', type: 'button', onClick: safely(doExport) }, t('backupNow')),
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
          t('later'),
        ),
      ),
    );
  }

  // ------------------------------------------------------------------ shared by Home and Milestones
  const milestoneIcon = (m) => (m.passed ? '✓' : m.kind === 'year' ? '💍' : '💗');

  function birthdayList() {
    return settings.people
      .map((p, i) => ({ id: `birthday${i + 1}`, name: personName(settings, i), date: p.birthday }))
      .filter((b, i) => settings.people[i].birthday);
  }

  function upcomingSpecial(now) {
    return upcomingSpecialDays(now, { birthdays: birthdayList() });
  }

  // ------------------------------------------------------------------ anniversaries, birthdays, holidays: fireworks per occasion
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
          ? h('button', { class: 'fire-btn', type: 'button', onClick: () => showFireworks(items) }, t('fireworksAgain'))
          : null,
      ),
    );
  }

  /** Progress bar from the last milestone passed (or the start date) to the next one. */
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
          'aria-label': t('progressTo', { label: next.label }),
          'aria-valuemin': '0',
          'aria-valuemax': '100',
          'aria-valuenow': String(pct),
        },
        h('span', { class: 'progress-fill', style: `width: ${pct}%` }),
      ),
      h('div', { class: 'progress-meta' }, h('span', {}, passed ? t('fromMilestone', { label: passed.label }) : t('fromStart')), h('span', {}, `${pct}%`)),
    );
  }

  // ------------------------------------------------------------------ Home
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
    const clockEl = h('p', { class: 'clock', 'aria-label': t('clockLabel') }, formatClock(clock));
    live = { clockEl, countEl };

    const next = future ? null : nextMilestone(start, now, mode);
    const heartEl = h('span', { class: 'heart', 'aria-hidden': 'true', onClick: () => heartBurst(heartEl, 12) }, '♥');

    // On an anniversary, birthday or holiday: show the greeting and launch fireworks once.
    const celebrations = todayCelebrations({ startDate: start, countMode: mode, birthdays: birthdayList() }, now);
    if (celebrations.length && celebratedKey !== renderedKey) {
      celebratedKey = renderedKey;
      clearTimeout(fireworksTimer);
      fireworksTimer = setTimeout(() => showFireworks(celebrations), 700);
    }
    const parts = [];
    if (ymd) {
      if (ymd.years) parts.push(t('years', { n: ymd.years }));
      if (ymd.months) parts.push(t('months', { n: ymd.months }));
      if (ymd.days || parts.length === 0) parts.push(t('days', { n: ymd.days }));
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
        h('p', { class: 'caption' }, future ? t('untilStart') : t('togetherFor')),
        h('div', { class: 'count' }, h('span', { class: 'count-box' }, countEl), h('span', { class: 'count-unit' }, t('daysUnit', { n: shown }))),
        ymd ? h('p', { class: 'ymd' }, parts.join(' ')) : null,
        clockEl,
        h('p', { class: 'caption small' }, future ? t('clockCaptionFuture') : t('clockCaption')),
        h('p', { class: 'since' }, t('since', { date: formatKey(start), mode: MODE_LABELS[mode].title().toLowerCase() })),
      ),
      next
        ? h(
            'section',
            { class: 'card next' },
            h('h2', {}, t('nextMilestone')),
            h('p', { class: 'next-title' }, next.label),
            h('p', { class: 'next-left' }, next.daysLeft === 0 ? t('today') : t('leftWithDate', { n: next.daysLeft, date: formatKey(next.dateKey) })),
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
        h('p', { class: 'special-label' }, t('upcoming')),
        h('strong', {}, d.name),
        h('span', { class: 'sub' }, `${formatKey(d.dateKey)}${d.age != null ? t('turning', { age: d.age }) : ''}`),
      ),
      h('span', { class: 'badge pill' }, d.daysLeft === 0 ? t('badgeToday') : t('badgeLeft', { n: d.daysLeft })),
    );
  }

  // ------------------------------------------------------------------ Milestones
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
        h('span', { class: 'badge pill' }, m.passed ? t('badgePassed') : m.daysLeft === 0 ? t('badgeToday') : t('badgeLeft', { n: m.daysLeft })),
      );

    return h(
      'main',
      { class: 'screen list' },
      h('h1', {}, t('milestonesTitle')),
      future ? h('p', { class: 'note' }, t('futureNote')) : null,
      next
        ? h(
            'section',
            { class: 'card next' },
            h('h2', {}, t('countdownNext')),
            h('p', { class: 'next-title' }, next.label),
            h('p', { class: 'next-left' }, next.daysLeft === 0 ? t('today') : t('left', { n: next.daysLeft })),
            h('p', { class: 'sub' }, formatKey(next.dateKey)),
            progressBar(start, now, mode, next),
          )
        : null,
      h('ul', { class: 'rows timeline' }, items.map(milestoneRow)),
      h('h1', { class: 'spaced' }, t('specialDays')),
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
              h('span', { class: 'sub' }, `${formatKey(d.dateKey)}${d.age != null ? t('turning', { age: d.age }) : ''}`),
            ),
            h('span', { class: 'badge pill' }, d.daysLeft === 0 ? t('badgeToday') : t('badgeLeft', { n: d.daysLeft })),
          ),
        ),
      ),
    );
  }

  // ------------------------------------------------------------------ Setup
  function startSetup() {
    draft = {
      startDate: settings.startDate ?? '',
      people: settings.people.map((p) => ({ ...p })),
      avatars: {}, // key -> new photo record | null (remove)
      error: '',
    };
    go('setup');
  }

  /** Switch to screen `next` with a transition (see transition.js). */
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
      const name = draft.people[i].name || t('someoneN', { n: i + 1 });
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
        h('label', { class: 'btn small', for: `file-${key}` }, t('choosePhoto')),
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
          t('removePhoto'),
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
        h('legend', {}, t('personN', { n: i + 1 })),
        avatarPicker(`avatar${i + 1}`, i),
        h(
          'label',
          { class: 'field' },
          h('span', {}, t('name')),
          h('input', {
            type: 'text',
            maxLength: 40,
            value: draft.people[i].name,
            placeholder: i === 0 ? t('yourName') : t('partnerName'),
            autocomplete: 'off',
            onInput: (e) => {
              draft.people[i].name = e.target.value;
            },
          }),
        ),
        h(
          'label',
          { class: 'field' },
          h('span', {}, t('birthdayOptional')),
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
      languageSwitch('lang-switch'),
      h('h1', {}, hasData ? t('editInfo') : t('welcome')),
      !hasData ? h('p', { class: 'note' }, t('welcomeNote')) : null,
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
          h('span', {}, t('startDate')),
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
            ? h('button', { class: 'btn ghost', type: 'button', onClick: () => { draft = null; go('settings'); } }, t('cancel'))
            : null,
          h('button', { class: 'btn', type: 'submit' }, t('save')),
        ),
      ),
    );
  }

  async function saveSetup(errorEl) {
    if (!isValidDateKey(draft.startDate)) {
      draft.error = t('invalidStart');
      errorEl.textContent = draft.error;
      return;
    }
    if (!db && Object.keys(draft.avatars).length) {
      draft.error = t('photosBlocked');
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

  // ------------------------------------------------------------------ Settings
  async function setBackground(file) {
    if (!db) throw new Error(t('photosBlocked'));
    await putPhoto(db, await compressImage(file, 'background'));
    await loadPhotos();
    render();
  }

  function settingsScreen(now) {
    const status = backupReminderStatus(settings, now);
    const lastBackup = settings.lastBackupAt == null ? t('neverBackup') : t('lastBackup', { date: formatTimestamp(settings.lastBackupAt) });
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
      h('h1', {}, t('settingsTitle')),
      dbError ? h('p', { class: 'error' }, t('photosBlockedNote')) : null,
      h('section', { class: 'card' }, h('h2', {}, t('language')), languageSwitch('lang-choices')),
      h(
        'section',
        { class: 'card' },
        h('h2', {}, t('countMode')),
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
            h('span', {}, h('strong', {}, MODE_LABELS[mode].title()), h('span', { class: 'sub' }, MODE_LABELS[mode].hint())),
          ),
        ),
      ),
      h(
        'section',
        { class: 'card' },
        h('h2', {}, t('themeColor')),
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
            { class: 'swatch custom', title: t('otherColor') },
            h('input', {
              type: 'color',
              value: settings.themeColor,
              'aria-label': t('otherColor'),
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
        h('h2', {}, t('background')),
        photos.background ? h('img', { class: 'bg-preview', src: photos.background, alt: t('currentBackground') }) : h('p', { class: 'sub' }, t('noBackground')),
        h(
          'div',
          { class: 'row-actions' },
          h('label', { class: 'btn small', for: 'file-background' }, t('choosePhoto')),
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
                t('removeBackground'),
              )
            : null,
        ),
      ),
      h(
        'section',
        { class: 'card' },
        h('h2', {}, t('coupleInfo')),
        h('p', { class: 'sub' }, t('coupleSummary', { date: formatKey(settings.startDate), a: personName(settings, 0), b: personName(settings, 1) })),
        h('button', { class: 'btn small', type: 'button', onClick: startSetup }, t('editInfo')),
      ),
      h(
        'section',
        { class: 'card' },
        h('h2', {}, t('backupTitle')),
        h('p', { class: 'sub' }, t('backupNote')),
        h('p', { class: status.due ? 'error' : 'sub' }, lastBackup),
        h(
          'div',
          { class: 'row-actions' },
          h('button', { class: 'btn small', type: 'button', onClick: safely(doExport) }, t('backupToFile')),
          h('button', { class: 'btn small ghost', type: 'button', onClick: safely(doImport) }, t('restoreFromFile')),
        ),
      ),
    );
  }

  // ------------------------------------------------------------------ backup / restore
  async function doExport() {
    if (!db) throw new Error(t('exportBlocked'));
    const now = nowFn();
    const { filename, text } = await createBackupFile(db, now, storage);
    const result = await getFileAdapter().saveTextFile({ filename, text, mime: 'application/json' });
    if (!result.saved) {
      notify(t('exportCancelled'));
      return;
    }
    settings = markBackedUp(now, storage);
    notify(t('exportDone'));
    render();
  }

  async function doImport() {
    if (!db) throw new Error(t('importBlocked'));
    const picked = await getFileAdapter().pickTextFile();
    if (!picked) return;
    let parsed;
    try {
      parsed = parseBackup(picked.text);
    } catch (err) {
      if (err instanceof BackupError) {
        await dialog({
          title: t('badFileTitle'),
          body: [err.message, t('dataKept')],
          confirmText: t('gotIt'),
        });
        return;
      }
      throw err;
    }
    const info = [
      t('backupInfo', {
        date: formatTimestamp(Date.parse(parsed.exportedAt)),
        start: parsed.settings.startDate ? formatKey(parsed.settings.startDate) : t('notSet'),
        photos: parsed.photos.length,
      }),
      t('overwriteWarning'),
    ];
    const ok = await dialog({ title: t('restoreTitle'), body: info, confirmText: t('overwrite'), cancelText: t('cancel') });
    if (!ok) return;
    settings = await restoreBackup(db, parsed, nowFn(), storage);
    await loadPhotos();
    draft = null;
    screen = settings.startDate ? 'home' : 'setup';
    render();
    notify(t('restored'));
  }

  // ------------------------------------------------------------------ shell and update loop
  function render() {
    const now = nowFn();
    renderedKey = toDateKey(now);
    live = null;
    const keep = root.querySelector('.toast');
    root.replaceChildren();
    root.className = 'app';
    applyTheme(root, settings.themeColor);
    // Also set on <html> so the page background and status-bar strip (outside .app) follow the theme color.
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
          { class: 'tabs', 'aria-label': t('navLabel') },
          TABS.map((tab) =>
            h(
              'button',
              {
                class: `tab${screen === tab.id ? ' active' : ''}`,
                type: 'button',
                'aria-current': screen === tab.id ? 'page' : null,
                onClick: () => go(tab.id),
              },
              screen === tab.id ? h('span', { class: 'tab-pill', 'aria-hidden': 'true' }) : null,
              h('span', { class: 'tab-icon', 'aria-hidden': 'true' }, tab.icon),
              tab.label(),
            ),
          ),
        ),
      );
    }
    if (keep) root.append(keep);
    if (entering) reveal(root);
  }

  /** Every second: re-render everything when the local date changes (past midnight), otherwise just tick the clock. */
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
