// Minimal i18n: English and Vietnamese.
// Each module owns its own dictionary and gets a translator with `translator(dict)`:
//
//   const t = translator({
//     en: { hello: 'Hello', days: ({ n }) => `${n} ${n === 1 ? 'day' : 'days'}` },
//     vi: { hello: 'Xin chào', days: ({ n }) => `${n} ngày` },
//   });
//   t('days', { n: 3 }); // -> '3 days' or '3 ngày' depending on the current language
//
// The current language is global. It defaults to English so tests are deterministic;
// the app calls `loadLanguage()` at start-up (saved choice, else the device language).

export const LANGUAGES = Object.freeze({ en: 'English', vi: 'Tiếng Việt' });
export const LANGUAGE_KEY = 'dny.language';

let current = 'en';

export function getLanguage() {
  return current;
}

/** 'vi' when the device's preferred language is Vietnamese, otherwise 'en'. */
export function detectLanguage(nav = globalThis.navigator) {
  const first = (nav?.languages?.[0] || nav?.language || '').toLowerCase();
  return first.startsWith('vi') ? 'vi' : 'en';
}

function safeStorage(storage) {
  try {
    return storage ?? globalThis.localStorage ?? null;
  } catch {
    return null; // access to localStorage can throw when storage is blocked
  }
}

function applyToDocument(lang) {
  if (typeof document !== 'undefined' && document.documentElement) document.documentElement.lang = lang;
}

/** Use the saved language, or detect it from the device. Returns the language now in use. */
export function loadLanguage({ storage, nav } = {}) {
  let saved = null;
  try {
    saved = safeStorage(storage)?.getItem(LANGUAGE_KEY) ?? null;
  } catch {
    saved = null;
  }
  current = saved in LANGUAGES ? saved : detectLanguage(nav);
  applyToDocument(current);
  return current;
}

/** Switch language and remember the choice. Throws on an unknown language code. */
export function setLanguage(lang, { storage, persist = true } = {}) {
  if (!(lang in LANGUAGES)) throw new RangeError(`Unknown language: "${lang}"`);
  current = lang;
  applyToDocument(lang);
  if (persist) {
    try {
      safeStorage(storage)?.setItem(LANGUAGE_KEY, lang);
    } catch {
      // Not saving the choice is acceptable; the app still works in this session.
    }
  }
  return lang;
}

/**
 * Build a translator for a module-owned dictionary `{ en: {...}, vi: {...} }`.
 * A value is a string or a function of the params object. Missing Vietnamese entries fall back to English;
 * a key missing in English too is a programming error and throws.
 */
export function translator(dict) {
  return (key, params) => {
    const value = dict[current]?.[key] ?? dict.en?.[key];
    if (value === undefined) throw new Error(`Missing message: "${key}"`);
    return typeof value === 'function' ? value(params ?? {}) : value;
  };
}
