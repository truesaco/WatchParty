// Generates the PWA icons (football mark on #0A60E0 (accent blue)) with no dependencies: node:zlib + a tiny PNG encoder.
// Run: node scripts/make-icons.mjs   (output is committed in public/icons/, so the build does not need it)
import { deflateSync, crc32 } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const BG = [0x0a, 0x60, 0xe0];
const BALL = [0xf5, 0xf5, 0xf0];
const PATCH = [0x0b, 0x1f, 0x14];

function pentagon(cx, cy, R, rot, x, y) {
  // inside test for a regular pentagon with circumradius R and first vertex at angle rot
  const apothem = R * Math.cos(Math.PI / 5);
  for (let k = 0; k < 5; k++) {
    const a = rot + (k + 0.5) * ((2 * Math.PI) / 5);
    if ((x - cx) * Math.cos(a) + (y - cy) * Math.sin(a) > apothem) return false;
  }
  return true;
}

function sample(x, y) {
  const r = Math.hypot(x, y);
  if (r > 1) return BG;
  const up = -Math.PI / 2;
  if (pentagon(0, 0, 0.36, up, x, y)) return PATCH;
  for (let k = 0; k < 5; k++) {
    const a = up + (k * 2 * Math.PI) / 5;
    const ca = Math.cos(a), sa = Math.sin(a);
    // seam from the pentagon vertex outwards
    const along = x * ca + y * sa, across = -x * sa + y * ca;
    if (along > 0.3 && along < 0.78 && Math.abs(across) < 0.035) return PATCH;
    // partial pentagon on the rim, pointing inwards
    if (pentagon(1.14 * ca, 1.14 * sa, 0.4, a + Math.PI, x, y)) return PATCH;
  }
  return BALL;
}

function render(size, ballRadiusRatio) {
  const px = Buffer.alloc(size * size * 3);
  const R = size * ballRadiusRatio, c = size / 2, S = 3;
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    let r = 0, g = 0, b = 0;
    for (let sj = 0; sj < S; sj++) for (let si = 0; si < S; si++) {
      const col = sample((i + (si + 0.5) / S - c) / R, (j + (sj + 0.5) / S - c) / R);
      r += col[0]; g += col[1]; b += col[2];
    }
    const o = (j * size + i) * 3, n = S * S;
    px[o] = Math.round(r / n); px[o + 1] = Math.round(g / n); px[o + 2] = Math.round(b / n);
  }
  return px;
}

function png(size, rgb) {
  const chunk = (type, data) => {
    const t = Buffer.from(type), len = Buffer.alloc(4), crc = Buffer.alloc(4);
    len.writeUInt32BE(data.length); crc.writeUInt32BE(crc32(Buffer.concat([t, data])) >>> 0);
    return Buffer.concat([len, t, data, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 2; // 8-bit RGB
  const raw = Buffer.alloc(size * (size * 3 + 1));
  for (let y = 0; y < size; y++) rgb.copy(raw, y * (size * 3 + 1) + 1, y * size * 3, (y + 1) * size * 3);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'icons');
mkdirSync(out, { recursive: true });
// Ball radius 0.40 of the icon; maskable keeps everything inside the central 80% safe zone (0.32 fits in 0.4 radius circle).
const files = [['icon-192.png', 192, 0.4], ['icon-512.png', 512, 0.4], ['maskable-512.png', 512, 0.3], ['apple-touch-icon-180.png', 180, 0.4]];
for (const [name, size, ratio] of files) writeFileSync(join(out, name), png(size, render(size, ratio)));
console.log('icons written to public/icons');
