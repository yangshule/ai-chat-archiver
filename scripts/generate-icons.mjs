import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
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

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function renderIconRGBA(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const r = size * 0.24;
  const cx = (size - 1) / 2;
  const cy = (size - 1) / 2;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const dx = Math.max(Math.abs(x - cx) - (size / 2 - r - 0.5), 0);
      const dy = Math.max(Math.abs(y - cy) - (size / 2 - r - 0.5), 0);
      const dist = Math.hypot(dx, dy) - r;
      if (dist > 0.7) {
        rgba[idx + 3] = 0;
        continue;
      }
      const alpha = Math.max(0, Math.min(1, 0.7 - dist));
      const t = (x + y) / (2 * size);
      let red = Math.round(79 + (37 - 79) * t);
      let green = Math.round(70 + (99 - 70) * t);
      let blue = Math.round(229 + (235 - 229) * t);

      // Stylized chat bubble + bookmark lines in white
      const nx = x / size;
      const ny = y / size;
      const inBubble = nx >= 0.22 && nx <= 0.78 && ny >= 0.24 && ny <= 0.68;
      const inTail = ny > 0.66 && ny <= 0.79 && nx >= 0.30 && nx <= 0.44 && (nx - 0.30) <= (0.79 - ny);
      const line1 = ny >= 0.35 && ny <= 0.41 && nx >= 0.32 && nx <= 0.68;
      const line2 = ny >= 0.47 && ny <= 0.53 && nx >= 0.32 && nx <= 0.62;
      const line3 = ny >= 0.57 && ny <= 0.62 && nx >= 0.32 && nx <= 0.52;
      if (inBubble || inTail) {
        if (line1 || line2 || line3) {
          red = 79;
          green = 70;
          blue = 229;
        } else {
          red = 255;
          green = 255;
          blue = 255;
        }
      }
      rgba[idx] = red;
      rgba[idx + 1] = green;
      rgba[idx + 2] = blue;
      rgba[idx + 3] = Math.round(alpha * 255);
    }
  }
  return rgba;
}

function encodePNG(size, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0; // filter none
    rgba.copy(raw, rowStart + 1, y * size * 4, (y + 1) * size * 4);
  }
  const idat = zlib.deflateSync(raw);
  return Buffer.concat([
    sig,
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

const outDir = path.resolve(process.cwd(), 'public', 'icons');
fs.mkdirSync(outDir, { recursive: true });

for (const size of [16, 48, 128]) {
  const png = encodePNG(size, renderIconRGBA(size));
  const target = path.join(outDir, `icon-${size}.png`);
  fs.writeFileSync(target, png);
  console.log(`Generated ${target} (${size}x${size}, ${png.length} bytes)`);
}
