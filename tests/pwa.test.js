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

  it('precache lists every file in dist (except sw.js) and nothing extra', () => {
    const { PRECACHE_URLS } = loadSw(outDir);
    const expected = listFiles(outDir).filter((f) => f !== 'sw.js');
    expect(expected.length).toBeGreaterThan(5);
    expect([...PRECACHE_URLS].sort()).toEqual(expected);
    expect(PRECACHE_URLS).toContain('index.html');
    expect(PRECACHE_URLS.some((f) => /^assets\/.+\.js$/.test(f))).toBe(true);
    expect(PRECACHE_URLS.some((f) => /^assets\/.+\.css$/.test(f))).toBe(true);
  });

  it('cache version is injected, the cache name carries it, no placeholder marker remains', () => {
    const { src, CACHE_VERSION, CACHE_NAME } = loadSw(outDir);
    expect(CACHE_VERSION).toMatch(/^[0-9a-f]{12}$/);
    expect(CACHE_NAME.endsWith(CACHE_VERSION)).toBe(true);
    expect(src).not.toMatch(/__PRECACHE_URLS__|__CACHE_VERSION__/);
  });

  it('sw.js has install (skipWaiting), activate (delete old caches, claim) and fetch', () => {
    const { src, listeners } = loadSw(outDir);
    expect(Object.keys(listeners).sort()).toEqual(['activate', 'fetch', 'install']);
    expect(src).toContain('skipWaiting');
    expect(src).toContain('clients.claim');
    expect(src).toContain('caches.delete');
  });

  it('manifest is valid: standalone, relative paths, 192/512 + maskable icons, files exist at the right size', () => {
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

  it('index.html: 180px apple-touch-icon and relative paths (works in a sub-folder)', () => {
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

  it('registers in production on the web', () => {
    set('window', {}); set('location', { protocol: 'https:' }); set('navigator', { serviceWorker: {} });
    expect(shouldRegister({ prod: true })).toBe(true);
  });
  it('does not register in dev', () => {
    expect(shouldRegister({ prod: false })).toBe(false);
  });
  it('does not register inside Capacitor (isNativePlatform or capacitor: scheme)', () => {
    set('window', { Capacitor: { isNativePlatform: () => true } });
    expect(isCapacitorNative()).toBe(true);
    expect(shouldRegister({ prod: true })).toBe(false);
    set('window', {}); set('location', { protocol: 'capacitor:' });
    expect(shouldRegister({ prod: true })).toBe(false);
  });
  it('does not register when the browser has no service worker support', () => {
    set('window', {}); set('location', { protocol: 'https:' }); set('navigator', {});
    expect(shouldRegister({ prod: true })).toBe(false);
  });
});
