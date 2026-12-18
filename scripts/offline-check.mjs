// Automated check: build → preview → first load → go offline → reload still opens.
// Run on the root path and on a sub-path (/sub/) to check it works on GitHub Pages.
// Uses the Chrome installed on the machine (playwright-core, no browser download). Run: npm run check:offline
import { chromium } from 'playwright-core';
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, extname, resolve } from 'node:path';

const dist = resolve('dist');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const prefix = process.argv[2] || '/dem-ngay-yeu/';

const server = createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (!p.startsWith(prefix)) { res.writeHead(404).end(); return; }
  p = p.slice(prefix.length) || 'index.html';
  if (p.endsWith('/')) p += 'index.html';
  const f = join(dist, p);
  if (!f.startsWith(dist) || !existsSync(f) || statSync(f).isDirectory()) { res.writeHead(404).end('nf'); return; }
  res.writeHead(200, { 'content-type': types[extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' });
  res.end(readFileSync(f));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}${prefix}`;

let browser, failed = false;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) failed = true; };
try {
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto(url);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => navigator.serviceWorker.controller || true);
  await page.evaluate(() => localStorage.setItem('probe', 'kept'));
  await page.reload(); // the SW now controls the page
  ok(await page.evaluate(() => !!navigator.serviceWorker.controller), 'service worker controls the page after the first load');
  const cached = await page.evaluate(async () => (await caches.keys()));
  ok(cached.length === 1 && cached[0].startsWith('dem-ngay-yeu-'), `exactly 1 cache exists: ${cached}`);

  await ctx.setOffline(true);
  await page.reload();
  ok((await page.innerHTML('#app')).trim().length > 0 && (await page.title()) === 'Love Days', 'offline + reload: the app still opens (UI rendered)');
  ok(await page.evaluate(() => localStorage.getItem('probe')) === 'kept', 'localStorage is intact');
  const nav = await page.goto(url + 'does-not-exist?x=1').catch(() => null);
  ok(!!nav && nav.status() === 200, 'navigating to an unknown path while offline returns the app shell');
  await ctx.setOffline(false);
} catch (e) {
  console.error(e); failed = true;
} finally {
  await browser?.close();
  server.close();
}
process.exit(failed ? 1 : 0);
