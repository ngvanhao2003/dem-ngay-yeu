// Kiểm tra tự động: build → preview → tải lần đầu → ngắt mạng → tải lại vẫn mở được.
// Chạy trên đường dẫn gốc và cả đường dẫn con (/sub/) để kiểm tra chạy được ở GitHub Pages.
// Dùng Chrome cài sẵn trên máy (playwright-core, không tải trình duyệt). Chạy: npm run check:offline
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
  await page.evaluate(() => localStorage.setItem('probe', 'giu-lai'));
  await page.reload(); // SW đã kiểm soát trang
  ok(await page.evaluate(() => !!navigator.serviceWorker.controller), 'service worker kiểm soát trang sau lần tải đầu');
  const cached = await page.evaluate(async () => (await caches.keys()));
  ok(cached.length === 1 && cached[0].startsWith('dem-ngay-yeu-'), `có đúng 1 cache: ${cached}`);

  await ctx.setOffline(true);
  await page.reload();
  ok((await page.innerHTML('#app')).trim().length > 0 && (await page.title()) === 'Đếm ngày yêu', 'ngắt mạng + tải lại: app vẫn mở được (có giao diện)');
  ok(await page.evaluate(() => localStorage.getItem('probe')) === 'giu-lai', 'localStorage còn nguyên');
  const nav = await page.goto(url + 'khong-ton-tai?x=1').catch(() => null);
  ok(!!nav && nav.status() === 200, 'điều hướng đường dẫn lạ lúc offline trả về app shell');
  await ctx.setOffline(false);
} catch (e) {
  console.error(e); failed = true;
} finally {
  await browser?.close();
  server.close();
}
process.exit(failed ? 1 : 0);
