import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { build } from 'vite';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { listFiles } from '../scripts/pwa-plugin.js';
import { shouldRegister, isCapacitorNative } from '../src/pwa.js';

const root = fileURLToPath(new URL('..', import.meta.url));
let outDir;

function pngSize(file) {
  const b = readFileSync(file);
  expect(b.subarray(1, 4).toString()).toBe('PNG');
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
}

function loadSw(dir) {
  const src = readFileSync(join(dir, 'sw.js'), 'utf8');
  const listeners = {};
  const sandbox = {
    self: { addEventListener: (t, f) => (listeners[t] = f), registration: { scope: 'http://x/' } },
    caches: {}, URL, Request, fetch: () => {},
  };
  vm.runInNewContext(src, sandbox);
  return { src, ...vm.runInNewContext('({CACHE_VERSION, PRECACHE_URLS, CACHE_NAME})', sandbox), listeners };
}

describe('PWA build', () => {
  beforeAll(async () => {
    outDir = mkdtempSync(join(tmpdir(), 'dny-dist-'));
    await build({ root, logLevel: 'silent', build: { outDir, emptyOutDir: true } });
  }, 60000);
  afterAll(() => rmSync(outDir, { recursive: true, force: true }));

  it('precache có đủ mọi file trong dist (trừ sw.js) và không thừa', () => {
    const { PRECACHE_URLS } = loadSw(outDir);
    const expected = listFiles(outDir).filter((f) => f !== 'sw.js');
    expect(expected.length).toBeGreaterThan(5);
    expect([...PRECACHE_URLS].sort()).toEqual(expected);
    expect(PRECACHE_URLS).toContain('index.html');
    expect(PRECACHE_URLS.some((f) => /^assets\/.+\.js$/.test(f))).toBe(true);
    expect(PRECACHE_URLS.some((f) => /^assets\/.+\.css$/.test(f))).toBe(true);
  });

  it('phiên bản cache được thay, tên cache gắn phiên bản, không còn dấu hiệu chưa thay', () => {
    const { src, CACHE_VERSION, CACHE_NAME } = loadSw(outDir);
    expect(CACHE_VERSION).toMatch(/^[0-9a-f]{12}$/);
    expect(CACHE_NAME.endsWith(CACHE_VERSION)).toBe(true);
    expect(src).not.toMatch(/__PRECACHE_URLS__|__CACHE_VERSION__/);
  });

  it('sw.js có install(skipWaiting), activate(xóa cache cũ, claim), fetch', () => {
    const { src, listeners } = loadSw(outDir);
    expect(Object.keys(listeners).sort()).toEqual(['activate', 'fetch', 'install']);
    expect(src).toContain('skipWaiting');
    expect(src).toContain('clients.claim');
    expect(src).toContain('caches.delete');
  });

  it('manifest hợp lệ: standalone, đường dẫn tương đối, icon 192/512 + maskable, file tồn tại đúng kích thước', () => {
    const m = JSON.parse(readFileSync(join(outDir, 'manifest.webmanifest'), 'utf8'));
    expect(m.display).toBe('standalone');
    expect(m.name).toBeTruthy();
    expect(m.short_name).toBeTruthy();
    expect(m.theme_color).toMatch(/^#/);
    expect(m.background_color).toMatch(/^#/);
    for (const k of ['start_url', 'scope']) expect(m[k]).toMatch(/^\.\/?/);
    for (const purpose of ['any', 'maskable']) {
      for (const size of [192, 512]) {
        const icon = m.icons.find((i) => i.purpose === purpose && i.sizes === `${size}x${size}`);
        expect(icon, `${purpose} ${size}`).toBeTruthy();
        expect(icon.src.startsWith('/')).toBe(false);
        expect(pngSize(join(outDir, icon.src))).toEqual([size, size]);
      }
    }
  });

  it('index.html: apple-touch-icon 180px và đường dẫn tương đối (chạy ở thư mục con)', () => {
    const html = readFileSync(join(outDir, 'index.html'), 'utf8');
    const touch = html.match(/rel="apple-touch-icon"[^>]*href="([^"]+)"/);
    expect(touch).toBeTruthy();
    expect(pngSize(join(outDir, touch[1]))).toEqual([180, 180]);
    expect(html).not.toMatch(/(?:href|src)="\/(?!\/)/);
  });
});

describe('src/pwa.js', () => {
  const g = globalThis;
  const set = (k, v) => Object.defineProperty(g, k, { value: v, configurable: true, writable: true });
  const saved = {};
  beforeAll(() => { for (const k of ['window', 'navigator', 'location']) saved[k] = Object.getOwnPropertyDescriptor(g, k); });
  afterAll(() => { for (const k in saved) saved[k] ? Object.defineProperty(g, k, saved[k]) : delete g[k]; });

  it('đăng ký ở production trên web', () => {
    set('window', {}); set('location', { protocol: 'https:' }); set('navigator', { serviceWorker: {} });
    expect(shouldRegister({ prod: true })).toBe(true);
  });
  it('không đăng ký ở dev', () => {
    expect(shouldRegister({ prod: false })).toBe(false);
  });
  it('không đăng ký trong Capacitor (isNativePlatform hoặc scheme capacitor:)', () => {
    set('window', { Capacitor: { isNativePlatform: () => true } });
    expect(isCapacitorNative()).toBe(true);
    expect(shouldRegister({ prod: true })).toBe(false);
    set('window', {}); set('location', { protocol: 'capacitor:' });
    expect(shouldRegister({ prod: true })).toBe(false);
  });
  it('không đăng ký khi trình duyệt không hỗ trợ service worker', () => {
    set('window', {}); set('location', { protocol: 'https:' }); set('navigator', {});
    expect(shouldRegister({ prod: true })).toBe(false);
  });
});
