import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function renderIconRgba(size) {
  const data = Buffer.alloc(size * size * 4);
  const radius = size * 0.19;
  const cxDot = size * 0.765;
  const cyDot = size * 0.22;
  const rDot = size * 0.085;

  const setPixel = (x, y, r, g, b, a = 255) => {
    const idx = (y * size + x) * 4;
    data[idx] = r;
    data[idx + 1] = g;
    data[idx + 2] = b;
    data[idx + 3] = a;
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Rounded square mask
      const dx = Math.max(0, radius - x, x - (size - 1 - radius));
      const dy = Math.max(0, radius - y, y - (size - 1 - radius));
      if (dx * dx + dy * dy > radius * radius) {
        setPixel(x, y, 0, 0, 0, 0);
        continue;
      }

      // Deep slate background gradient
      const t = (x + y) / (2 * size);
      let r = Math.round(30 * (1 - t) + 15 * t);
      let g = Math.round(41 * (1 - t) + 23 * t);
      let b = Math.round(59 * (1 - t) + 42 * t);

      // Red LIVE indicator dot
      const ddx = x - cxDot;
      const ddy = y - cyDot;
      if (ddx * ddx + ddy * ddy <= rDot * rDot) {
        r = 239; g = 68; b = 68;
      }

      // Upper subtitle bar (original text)
      if (x >= size * 0.14 && x <= size * 0.86 && y >= size * 0.42 && y <= size * 0.54) {
        r = 148; g = 163; b = 184;
      }

      // Lower subtitle bar (Traditional Chinese translation)
      if (x >= size * 0.14 && x <= size * 0.86 && y >= size * 0.63 && y <= size * 0.80) {
        r = 56; g = 189; b = 248;
      }

      setPixel(x, y, r, g, b, 255);
    }
  }
  return data;
}

function encodePng(size, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = size * 4;
  const raw = Buffer.alloc((stride + 1) * size);
  for (let y = 0; y < size; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter none
    rgba.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }
  const compressed = zlib.deflateSync(raw);
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

const outDir = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', 'icons');
fs.mkdirSync(outDir, { recursive: true });
for (const size of [16, 32, 48, 128]) {
  const png = encodePng(size, renderIconRgba(size));
  fs.writeFileSync(path.join(outDir, `icon-${size}.png`), png);
}
console.log('Generated PNG icons: 16, 32, 48, 128');
