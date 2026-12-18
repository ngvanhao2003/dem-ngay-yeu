// Animated screen changes: the old screen blurs and slides away, the new one slides in, with sparkles and a light sweep.
// Uses the View Transitions API when available (Chrome/Android WebView 111+); otherwise the screen switches at once, with sparkles only.
// With reduced motion the screen switches immediately with no effects. Weak devices: fewer sparkles, no blur.

import { lowPower, reducedMotion } from './effects.js';

const SPARKLE_MS = 1100;
let sparkleTimer = 0;

/** Full-screen sparkle layer, removed by itself after ~1.1 seconds. */
export function sparkle(doc = document, count = lowPower() ? 12 : 24) {
  doc.querySelector('.sparkles')?.remove();
  clearTimeout(sparkleTimer);
  const layer = doc.createElement('div');
  layer.className = 'sparkles';
  layer.setAttribute('aria-hidden', 'true');
  const sweep = doc.createElement('span');
  sweep.className = 'sweep';
  layer.append(sweep);
  for (let i = 0; i < count; i++) {
    const s = doc.createElement('span');
    s.className = i % 4 === 0 ? 'spark dot' : 'spark';
    s.style.setProperty('--x', `${(Math.random() * 96 + 2).toFixed(1)}%`);
    s.style.setProperty('--y', `${(Math.random() * 90 + 4).toFixed(1)}%`);
    s.style.setProperty('--s', `${(Math.random() * 18 + 12).toFixed(0)}px`);
    s.style.setProperty('--d', `${(Math.random() * 380).toFixed(0)}ms`);
    s.style.setProperty('--r', `${(Math.random() * 120 - 60).toFixed(0)}deg`);
    layer.append(s);
  }
  doc.body.append(layer);
  sparkleTimer = setTimeout(() => layer.remove(), SPARKLE_MS);
}

/**
 * Change screen. `update` renders the new screen (synchronously). `dir`: 1 forward (slides left), -1 back, 0 fade in place.
 */
export function navigate(update, dir = 0) {
  if (reducedMotion()) {
    update();
    return;
  }
  const doc = document;
  const html = doc.documentElement;
  html.dataset.nav = dir > 0 ? 'forward' : dir < 0 ? 'back' : 'fade';
  if (typeof doc.startViewTransition !== 'function') {
    update();
    sparkle(doc);
    return;
  }
  const vt = doc.startViewTransition(() => {
    update();
    sparkle(doc);
  });
  active = vt;
  vt.finished.finally(() => {
    if (active === vt) active = null;
  });
  if (!listening) {
    listening = true;
    doc.addEventListener('click', onClickDuringTransition, true);
  }
}

// During a transition Chrome sends every tap to <html>, so tapping another tab would be lost.
// Catch that tap: skip the rest of the effect, then click the right control at that position.
let active = null;
let listening = false;
function onClickDuringTransition(e) {
  if (!active || e.target !== document.documentElement) return;
  const vt = active;
  const { clientX: x, clientY: y } = e;
  vt.skipTransition();
  vt.finished.finally(() =>
    requestAnimationFrame(() => {
      document.elementFromPoint(x, y)?.closest('button, a, label, [role="button"]')?.click();
    }),
  );
}
