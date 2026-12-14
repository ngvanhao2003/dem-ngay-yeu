// Plugin Vite: sau khi build xong, liệt kê mọi file trong dist và ghi danh sách precache
// + phiên bản cache vào dist/sw.js (thay hai dấu hiệu __PRECACHE_URLS__ và __CACHE_VERSION__).
// Phiên bản = hash nội dung của mọi file => đổi bất kỳ file nào là sw.js đổi byte => trình duyệt cập nhật.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';

export const SW_FILE = 'sw.js';

export function listFiles(dir, root = dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...listFiles(p, root));
    else out.push(relative(root, p).split(sep).join('/'));
  }
  return out.sort();
}

// Ghi danh sách vào <outDir>/sw.js. Trả về { urls, version }.
export function injectPrecache(outDir) {
  const swPath = join(outDir, SW_FILE);
  // sw.js tự nó không cần có trong danh sách; ".map" và ".DS_Store" không cần offline.
  const urls = listFiles(outDir).filter(
    (f) => f !== SW_FILE && !f.endsWith('.map') && !f.endsWith('.DS_Store'),
  );
  // "./" = trang gốc (start_url) → index.html
  const hash = createHash('sha256');
  for (const f of urls) hash.update(f).update(readFileSync(join(outDir, f)));
  const version = hash.digest('hex').slice(0, 12);
  let src = readFileSync(swPath, 'utf8');
  if (!src.includes('__PRECACHE_URLS__') || !src.includes('__CACHE_VERSION__')) {
    throw new Error('sw.js thiếu dấu hiệu __PRECACHE_URLS__ / __CACHE_VERSION__');
  }
  src = src
    .replace('__PRECACHE_URLS__', JSON.stringify(urls))
    .replace('__CACHE_VERSION__', version);
  writeFileSync(swPath, src);
  return { urls, version };
}

export function pwaPrecachePlugin() {
  let outDir;
  return {
    name: 'dem-ngay-yeu:pwa-precache',
    apply: 'build',
    enforce: 'post',
    configResolved(cfg) {
      outDir = resolve(cfg.root, cfg.build.outDir);
    },
    closeBundle() {
      const { urls, version } = injectPrecache(outDir);
      console.log(`[pwa] precache ${urls.length} file, phiên bản ${version}`);
    },
  };
}
