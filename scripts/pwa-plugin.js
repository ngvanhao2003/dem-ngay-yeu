// Vite plugin: after the build, list every file in dist and write the precache list
// + cache version into dist/sw.js (replacing the two markers __PRECACHE_URLS__ and __CACHE_VERSION__).
// Version = hash of every file's content => changing any file changes sw.js bytes => the browser updates.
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

// Write the list into <outDir>/sw.js. Returns { urls, version }.
export function injectPrecache(outDir) {
  const swPath = join(outDir, SW_FILE);
  // sw.js itself needn't be in the list; ".map" and ".DS_Store" aren't needed offline.
  const urls = listFiles(outDir).filter(
    (f) => f !== SW_FILE && !f.endsWith('.map') && !f.endsWith('.DS_Store'),
  );
  // "./" = root page (start_url) → index.html
  const hash = createHash('sha256');
  for (const f of urls) hash.update(f).update(readFileSync(join(outDir, f)));
  const version = hash.digest('hex').slice(0, 12);
  let src = readFileSync(swPath, 'utf8');
  if (!src.includes('__PRECACHE_URLS__') || !src.includes('__CACHE_VERSION__')) {
    throw new Error('sw.js is missing the __PRECACHE_URLS__ / __CACHE_VERSION__ markers');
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
      console.log(`[pwa] precached ${urls.length} files, version ${version}`);
    },
  };
}
