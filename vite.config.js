import { defineConfig } from 'vite';
import { pwaPrecachePlugin } from './scripts/pwa-plugin.js';

// Test luôn chạy theo giờ Việt Nam (UTC+7) để bắt lỗi lệch ngày 0h–7h sáng.
// Đặt ở đây (không đặt trong script npm) để chạy được cả trên Windows.
process.env.TZ = 'Asia/Ho_Chi_Minh';

export default defineConfig({
  // Đường dẫn tương đối: chạy được ở thư mục con (GitHub Pages) và trong Capacitor.
  base: './',
  plugins: [pwaPrecachePlugin()],
  test: {
    environment: 'node',
    include: ['tests/**/*.test.js'],
    env: { TZ: 'Asia/Ho_Chi_Minh' },
  },
});
