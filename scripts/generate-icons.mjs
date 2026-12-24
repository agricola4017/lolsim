import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function pointInPoly(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function renderIconPng(size, circular = false) {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  const shield = [
    [0.5, 0.125],
    [0.812, 0.234],
    [0.781, 0.565],
    [0.71, 0.755],
    [0.61, 0.85],
    [0.5, 0.9],
    [0.39, 0.85],
    [0.29, 0.755],
    [0.219, 0.565],
    [0.188, 0.234],
  ];
  const shieldInner = shield.map(([px, py]) => [0.5 + (px - 0.5) * 0.88, 0.51 + (py - 0.51) * 0.88]);
  const crown = [
    [0.32, 0.57],
    [0.355, 0.36],
    [0.445, 0.453],
    [0.5, 0.308],
    [0.555, 0.453],
    [0.645, 0.36],
    [0.68, 0.57],
  ];

  for (let y = 0; y < size; y++) {
    const rowOff = y * (size * 4 + 1);
    raw[rowOff] = 0; // filter None
    const ny = (y + 0.5) / size;

    for (let x = 0; x < size; x++) {
      const nx = (x + 0.5) / size;
      const off = rowOff + 1 + x * 4;

      // Rounded rect or circle mask
      let alpha = 255;
      if (circular) {
        const dx = nx - 0.5;
        const dy = ny - 0.5;
        if (dx * dx + dy * dy > 0.48 * 0.48) alpha = 0;
      } else {
        const rad = 0.2;
        const qx = Math.max(0, Math.abs(nx - 0.5) - (0.5 - rad));
        const qy = Math.max(0, Math.abs(ny - 0.5) - (0.5 - rad));
        if (qx * qx + qy * qy > rad * rad) alpha = 0;
      }

      if (alpha === 0) {
        raw[off] = 0;
        raw[off + 1] = 0;
        raw[off + 2] = 0;
        raw[off + 3] = 0;
        continue;
      }

      // Deep navy gradient background
      const t = (nx + ny) * 0.5;
      let r = Math.round(15 + t * 18);
      let g = Math.round(23 + t * 35);
      let b = Math.round(42 + t * 96);

      if (pointInPoly(nx, ny, shield)) {
        // Gold border
        r = 245;
        g = 178;
        b = 24;
        if (pointInPoly(nx, ny, shieldInner)) {
          // Royal esports blue shield fill (two-tone split)
          const shade = nx > 0.5 ? 0.84 : 1.0;
          r = Math.round(37 * shade);
          g = Math.round(99 * shade);
          b = Math.round(235 * shade);

          const inCrown = pointInPoly(nx, ny, crown);
          const inBand = nx >= 0.332 && nx <= 0.668 && ny >= 0.602 && ny <= 0.656;
          if (inCrown || inBand) {
            r = 251;
            g = 191;
            b = 36;
          }
        }
      }

      raw[off] = r;
      raw[off + 1] = g;
      raw[off + 2] = b;
      raw[off + 3] = alpha;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

const root = process.cwd();
const publicDir = path.join(root, 'public');
fs.mkdirSync(publicDir, { recursive: true });
fs.writeFileSync(path.join(publicDir, 'icon-192.png'), renderIconPng(192, false));
fs.writeFileSync(path.join(publicDir, 'icon-512.png'), renderIconPng(512, false));
console.log('Generated PWA icons: public/icon-192.png, public/icon-512.png');

const androidRes = path.join(root, 'android', 'app', 'src', 'main', 'res');
if (fs.existsSync(androidRes)) {
  const mipmaps = [
    ['mipmap-mdpi', 48, 108],
    ['mipmap-hdpi', 72, 162],
    ['mipmap-xhdpi', 96, 216],
    ['mipmap-xxhdpi', 144, 324],
    ['mipmap-xxxhdpi', 192, 432],
  ];
  for (const [folder, launcherSize, fgSize] of mipmaps) {
    const dir = path.join(androidRes, folder);
    if (!fs.existsSync(dir)) continue;
    fs.writeFileSync(path.join(dir, 'ic_launcher.png'), renderIconPng(launcherSize, false));
    fs.writeFileSync(path.join(dir, 'ic_launcher_round.png'), renderIconPng(launcherSize, true));
    fs.writeFileSync(path.join(dir, 'ic_launcher_foreground.png'), renderIconPng(fgSize, false));
  }
  console.log('Updated Android mipmap launcher icons!');
}
