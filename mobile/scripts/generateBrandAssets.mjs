/**
 * Generates crisp branded VANI AI PNG assets using only Node.js built-ins (zlib + fs).
 * Produces:
 *   - icon.png (1024x1024, opaque dark OLED + glowing violet sparkle)
 *   - android-icon-background.png (1024x1024, subtle obsidian-indigo radial gradient)
 *   - android-icon-foreground.png (1024x1024, transparent with centered adaptive-safe mark)
 *   - android-icon-monochrome.png (1024x1024, transparent white monochrome silhouette)
 *   - splash-icon.png (1024x1024, transparent luminous mark for dark splash)
 *   - favicon.png (48x48)
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ASSETS_DIR = path.resolve(__dirname, '../assets');

const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i += 1) {
  let c = i;
  for (let k = 0; k < 8; k += 1) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, pixelFn) {
  const stride = 1 + width * 4;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * stride;
    raw[rowStart] = 0; // filter: None
    for (let x = 0; x < width; x += 1) {
      const [r, g, b, a] = pixelFn(x, y, width, height);
      const off = rowStart + 1 + x * 4;
      raw[off] = Math.max(0, Math.min(255, Math.round(r)));
      raw[off + 1] = Math.max(0, Math.min(255, Math.round(g)));
      raw[off + 2] = Math.max(0, Math.min(255, Math.round(b)));
      raw[off + 3] = Math.max(0, Math.min(255, Math.round(a)));
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const compressed = zlib.deflateSync(raw, { level: 6 });
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', compressed),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** Astroid-like 4-point star SDF approximation (negative inside). */
function sparkleSdf(nx, ny, radius, sharpness = 0.56) {
  const ax = Math.abs(nx);
  const ay = Math.abs(ny);
  const d = Math.pow(ax, sharpness) + Math.pow(ay, sharpness);
  return Math.pow(d, 1 / sharpness) - radius;
}

function backgroundPixel(nx, ny) {
  const dist = Math.hypot(nx, ny);
  const glow = Math.exp(-dist * dist * 2.1);
  const edge = smoothstep(0.0, 1.35, dist);
  const r = 13 + glow * 46 - edge * 3;
  const g = 14 + glow * 34 - edge * 4;
  const b = 17 + glow * 88 - edge * 2;
  return [r, g, b, 255];
}

function foregroundSparkle(nx, ny, scale, monochrome = false) {
  // Primary 4-point VANI sparkle star
  const mainDist = sparkleSdf(nx, ny, 0.38 * scale, 0.52);
  const mainAlpha = 1 - smoothstep(-0.008, 0.012, mainDist);

  // Subtle companion accent sparkle (top-right)
  const subDist = sparkleSdf(nx - 0.25 * scale, ny + 0.24 * scale, 0.11 * scale, 0.58);
  const subAlpha = 1 - smoothstep(-0.006, 0.01, subDist);

  // Delicate outer orbital ring
  const ringDist = Math.abs(Math.hypot(nx, ny) - 0.5 * scale) - 0.011 * scale;
  const ringAlpha = (1 - smoothstep(-0.006, 0.008, ringDist)) * 0.42;

  const alpha = Math.max(mainAlpha, subAlpha, ringAlpha);
  if (alpha <= 0.001) return [0, 0, 0, 0];

  if (monochrome) {
    return [255, 255, 255, alpha * 255];
  }

  // Diagonal violet -> luminous periwinkle -> crisp ice-white core gradient
  const grad = Math.max(0, Math.min(1, (nx - ny + 0.45 * scale) / (0.9 * scale)));
  const core = Math.exp(-Math.hypot(nx, ny) * Math.hypot(nx, ny) * (12 / (scale * scale)));

  let r = 112 + grad * 68 + core * 95;
  let g = 92 + grad * 116 + core * 120;
  let b = 255;

  if (subAlpha > mainAlpha) {
    r = 180 + grad * 55;
    g = 195 + grad * 45;
    b = 255;
  } else if (ringAlpha > mainAlpha && ringAlpha > subAlpha) {
    r = 148;
    g = 138;
    b = 255;
  }

  return [r, g, b, alpha * 255];
}

function blendOver(dst, src) {
  const sa = src[3] / 255;
  const da = dst[3] / 255;
  const outA = sa + da * (1 - sa);
  if (outA <= 0) return [0, 0, 0, 0];
  return [
    (src[0] * sa + dst[0] * da * (1 - sa)) / outA,
    (src[1] * sa + dst[1] * da * (1 - sa)) / outA,
    (src[2] * sa + dst[2] * da * (1 - sa)) / outA,
    outA * 255,
  ];
}

function writeAsset(filename, size, pixelFn) {
  const buf = encodePng(size, size, pixelFn);
  fs.writeFileSync(path.join(ASSETS_DIR, filename), buf);
  console.log(`Generated ${filename} (${size}x${size}, ${buf.length} bytes)`);
}

fs.mkdirSync(ASSETS_DIR, { recursive: true });

// 1. Opaque app icon (1024x1024)
writeAsset('icon.png', 1024, (x, y, w, h) => {
  const nx = (x / (w - 1)) * 2 - 1;
  const ny = (y / (h - 1)) * 2 - 1;
  const bg = backgroundPixel(nx, ny);
  // Subtle rounded glowing tile behind the sparkle
  const halo = Math.exp(-Math.hypot(nx, ny) * Math.hypot(nx, ny) * 5.2) * 0.45;
  const glow = [124, 107, 255, halo * 255];
  const fg = foregroundSparkle(nx, ny, 1.05, false);
  return blendOver(blendOver(bg, glow), fg);
});

// 2. Android adaptive background (1024x1024)
writeAsset('android-icon-background.png', 1024, (x, y, w, h) => {
  const nx = (x / (w - 1)) * 2 - 1;
  const ny = (y / (h - 1)) * 2 - 1;
  return backgroundPixel(nx, ny);
});

// 3. Android adaptive foreground (1024x1024, scaled inside 66% safe zone)
writeAsset('android-icon-foreground.png', 1024, (x, y, w, h) => {
  const nx = (x / (w - 1)) * 2 - 1;
  const ny = (y / (h - 1)) * 2 - 1;
  return foregroundSparkle(nx, ny, 0.78, false);
});

// 4. Android monochrome themed icon (1024x1024)
writeAsset('android-icon-monochrome.png', 1024, (x, y, w, h) => {
  const nx = (x / (w - 1)) * 2 - 1;
  const ny = (y / (h - 1)) * 2 - 1;
  return foregroundSparkle(nx, ny, 0.78, true);
});

// 5. Splash icon (1024x1024 transparent)
writeAsset('splash-icon.png', 1024, (x, y, w, h) => {
  const nx = (x / (w - 1)) * 2 - 1;
  const ny = (y / (h - 1)) * 2 - 1;
  return foregroundSparkle(nx, ny, 0.72, false);
});

// 6. Favicon (48x48)
writeAsset('favicon.png', 48, (x, y, w, h) => {
  const nx = (x / (w - 1)) * 2 - 1;
  const ny = (y / (h - 1)) * 2 - 1;
  const bg = backgroundPixel(nx, ny);
  const fg = foregroundSparkle(nx, ny, 1.15, false);
  return blendOver(bg, fg);
});
