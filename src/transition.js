// Chuyển màn hình có hiệu ứng: màn cũ mờ nhòe trượt đi, màn mới trượt vào, kèm lấp lánh và vệt sáng lướt qua.
// Dùng View Transitions API khi có (Chrome/Android WebView 111+). Không có thì đổi màn ngay, chỉ thêm lấp lánh.
// Máy bật "giảm chuyển động" thì đổi màn ngay, không hiệu ứng gì. Máy yếu: ít sao hơn, bỏ làm nhòe.

import { lowPower, reducedMotion } from './effects.js';

const SPARKLE_MS = 1100;
let sparkleTimer = 0;

/** Lớp lấp lánh phủ toàn màn hình, tự gỡ sau ~1,1 giây. */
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
 * Đổi màn hình. `update` vẽ màn mới (đồng bộ). `dir`: 1 đi tới (trượt sang trái), -1 lùi lại, 0 hiện lên tại chỗ.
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

// Trong lúc chuyển, Chrome cho mọi cú chạm rơi vào <html> nên bấm tab khác sẽ mất.
// Bắt cú chạm đó: bỏ qua phần hiệu ứng còn lại rồi bấm lại đúng nút ở vị trí ấy.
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
