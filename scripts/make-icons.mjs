// Generates PLACEHOLDER icons (pink background + white heart) with plain Node, no libraries.
// NOT FINAL: real icon. To replace: overwrite the files in public/icons/ (keep names and sizes)
// or edit PINK / the heart function below and run: node scripts/make-icons.mjs
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const PINK = [0xe8, 0x57, 0x7a];
const WHITE = [255, 255, 255];
const outDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'icons');

// Heart: (x²+y²-1)³ - x²y³ <= 0, x,y in [-1.3,1.3]
function inHeart(u, v) {
  const x = u, y = -v; // v points down
  const a = x * x + y * y - 1;
  return a * a * a - x * x * y * y * y <= 0;
}

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

// heartScale: fraction of the icon edge the heart fills (maskable needs it smaller: 80% safe zone).
function png(size, heartScale) {
  const raw = Buffer.alloc((size * 3 + 1) * size);
  const SS = 3; // 3x3 anti-aliasing
  for (let py = 0; py < size; py++) {
    raw[py * (size * 3 + 1)] = 0;
    for (let px = 0; px < size; px++) {
      let hit = 0;
      for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
        const u = ((px + (sx + 0.5) / SS) / size - 0.5) * (2.6 / heartScale);
        const v = ((py + (sy + 0.5) / SS) / size - 0.5) * (2.6 / heartScale) + 0.08;
        if (inHeart(u, v)) hit++;
      }
      const t = hit / (SS * SS);
      const o = py * (size * 3 + 1) + 1 + px * 3;
      for (let i = 0; i < 3; i++) raw[o + i] = Math.round(PINK[i] * (1 - t) + WHITE[i] * t);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 2; // 8-bit RGB
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ]);
}

mkdirSync(outDir, { recursive: true });
const files = {
  'icon-192.png': [192, 0.62],
  'icon-512.png': [512, 0.62],
  'icon-maskable-192.png': [192, 0.46],
  'icon-maskable-512.png': [512, 0.46],
  'apple-touch-icon.png': [180, 0.62], // iOS rounds corners itself; background must be opaque (not transparent)
};
for (const [name, [size, scale]] of Object.entries(files)) {
  writeFileSync(join(outDir, name), png(size, scale));
  console.log('wrote', name);
}
