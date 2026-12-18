import { translator } from './i18n.js';

const t = translator({
  en: { pink: 'Pink', red: 'Red', orange: 'Orange', purple: 'Purple', blue: 'Blue', green: 'Green' },
  vi: { pink: 'Hồng', red: 'Đỏ', orange: 'Cam', purple: 'Tím', blue: 'Xanh dương', green: 'Xanh lá' },
});

// `name` is a getter so it is translated each time it is read (the language can change at runtime).
const preset = (key, color) => ({
  get name() {
    return t(key);
  },
  color,
});

/** Theme colours: suggested palette, plus a helper that picks readable text for a coloured background. */
export const THEME_PRESETS = Object.freeze([
  preset('pink', '#e8577a'),
  preset('red', '#d6334a'),
  preset('orange', '#e8743b'),
  preset('purple', '#8a5cc2'),
  preset('blue', '#3b82c4'),
  preset('green', '#3a9d7a'),
]);

function channel(v) {
  const c = v / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** Relative luminance (WCAG) of the colour '#rrggbb'. */
export function luminance(hex) {
  const n = parseInt(hex.slice(1), 16);
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}

/** Whether white or dark text reads better on background `hex`. */
export function readableOn(hex) {
  const L = luminance(hex);
  const whiteContrast = 1.05 / (L + 0.05);
  const darkContrast = (L + 0.05) / 0.05; // #000 text has luminance ~0
  return whiteContrast >= darkContrast * 0.55 ? '#ffffff' : '#1f1a1c';
}

/** Set the theme CSS variables on the root element. */
export function applyTheme(el, color) {
  el.style.setProperty('--color-primary', color);
  el.style.setProperty('--on-primary', readableOn(color));
}
