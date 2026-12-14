/** Màu chủ đề: bảng màu gợi ý và hàm tính màu chữ dễ đọc trên nền màu. */
export const THEME_PRESETS = Object.freeze([
  { name: 'Hồng', color: '#e8577a' },
  { name: 'Đỏ', color: '#d6334a' },
  { name: 'Cam', color: '#e8743b' },
  { name: 'Tím', color: '#8a5cc2' },
  { name: 'Xanh dương', color: '#3b82c4' },
  { name: 'Xanh lá', color: '#3a9d7a' },
]);

function channel(v) {
  const c = v / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** Độ sáng tương đối (WCAG) của màu '#rrggbb'. */
export function luminance(hex) {
  const n = parseInt(hex.slice(1), 16);
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}

/** Chữ trắng hay chữ tối đọc rõ hơn trên nền `hex`. */
export function readableOn(hex) {
  const L = luminance(hex);
  const whiteContrast = 1.05 / (L + 0.05);
  const darkContrast = (L + 0.05) / 0.05; // chữ #000 ~ độ sáng 0
  return whiteContrast >= darkContrast * 0.55 ? '#ffffff' : '#1f1a1c';
}

/** Gán biến CSS chủ đề lên phần tử gốc. */
export function applyTheme(el, color) {
  el.style.setProperty('--color-primary', color);
  el.style.setProperty('--on-primary', readableOn(color));
}
