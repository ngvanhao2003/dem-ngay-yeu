import { defineConfig } from 'vite';
import { pwaPrecachePlugin } from './scripts/pwa-plugin.js';

// Tests always run on Vietnam time (UTC+7) to catch off-by-one-day bugs between 00:00 and 07:00.
// Set here (not in an npm script) so it also works on Windows.
process.env.TZ = 'Asia/Ho_Chi_Minh';

export default defineConfig({
  // Relative paths: works in a sub-folder (GitHub Pages) and inside Capacitor.
  base: './',
  plugins: [pwaPrecachePlugin()],
  test: {
    environment: 'node',
    include: ['tests/**/*.test.js'],
    env: { TZ: 'Asia/Ho_Chi_Minh' },
  },
});
