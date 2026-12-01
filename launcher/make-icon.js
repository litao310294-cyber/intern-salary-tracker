// 生成 48x48 32-bit RGBA 原生 Windows 图标 (app.ico)
const fs = require('fs');
const path = require('path');

const W = 48;
const H = 48;
const pixels = Buffer.alloc(W * H * 4);

function insideRoundedRect(x, y, x0, y0, x1, y1, r) {
  const cx = Math.max(x0 + r, Math.min(x1 - r, x));
  const cy = Math.max(y0 + r, Math.min(y1 - r, y));
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy <= r * r;
}

// 绘制白色 ¥ 符号像素判定（屏幕坐标系 y 向下 0..47）
function isYenGlyph(x, y) {
  // 中心竖线 x in [22..25], y in [23..37]
  if (x >= 22 && x <= 25 && y >= 23 && y <= 37) return true;
  // 两条横杠
  if (x >= 16 && x <= 31 && y >= 25 && y <= 27) return true;
  if (x >= 16 && x <= 31 && y >= 30 && y <= 32) return true;
  // 上方 V 形两翼 y in [11..23]
  if (y >= 11 && y <= 23) {
    const t = (y - 11) / 12; // 0 -> 1
    const leftCenter = 14 + t * 9.5;
    const rightCenter = 33 - t * 9.5;
    if (Math.abs(x - leftCenter) <= 2.1 || Math.abs(x - rightCenter) <= 2.1) {
      return true;
    }
  }
  return false;
}

for (let sy = 0; sy < H; sy++) {
  for (let sx = 0; sx < W; sx++) {
    // BMP 像素从底向上存储
    const bmpRow = H - 1 - sy;
    const idx = (bmpRow * W + sx) * 4;

    if (!insideRoundedRect(sx + 0.5, sy + 0.5, 3, 3, 45, 45, 10)) {
      pixels[idx] = 0;
      pixels[idx + 1] = 0;
      pixels[idx + 2] = 0;
      pixels[idx + 3] = 0;
      continue;
    }

    if (isYenGlyph(sx, sy)) {
      // 白色符号 (BGRA)
      pixels[idx] = 255;
      pixels[idx + 1] = 255;
      pixels[idx + 2] = 255;
      pixels[idx + 3] = 255;
    } else {
      // 翡翠绿渐变背景 (#059669 -> #0d9488)
      const mix = (sx + sy) / (W + H);
      const r = Math.round(5 + mix * 8);
      const g = Math.round(150 - mix * 2);
      const b = Math.round(105 + mix * 31);
      pixels[idx] = b;
      pixels[idx + 1] = g;
      pixels[idx + 2] = r;
      pixels[idx + 3] = 255;
    }
  }
}

const andMaskRowBytes = Math.ceil(W / 32) * 4;
const andMask = Buffer.alloc(andMaskRowBytes * H, 0);

const bmpHeader = Buffer.alloc(40);
bmpHeader.writeUInt32LE(40, 0); // biSize
bmpHeader.writeInt32LE(W, 4); // biWidth
bmpHeader.writeInt32LE(H * 2, 8); // biHeight (XOR + AND)
bmpHeader.writeUInt16LE(1, 12); // biPlanes
bmpHeader.writeUInt16LE(32, 14); // biBitCount
bmpHeader.writeUInt32LE(0, 16); // biCompression
bmpHeader.writeUInt32LE(pixels.length + andMask.length, 20);

const imageData = Buffer.concat([bmpHeader, pixels, andMask]);

const icoHeader = Buffer.alloc(6);
icoHeader.writeUInt16LE(0, 0);
icoHeader.writeUInt16LE(1, 2); // type = 1 (ICO)
icoHeader.writeUInt16LE(1, 4); // count = 1

const dirEntry = Buffer.alloc(16);
dirEntry.writeUInt8(W, 0);
dirEntry.writeUInt8(H, 1);
dirEntry.writeUInt8(0, 2);
dirEntry.writeUInt8(0, 3);
dirEntry.writeUInt16LE(1, 4); // planes
dirEntry.writeUInt16LE(32, 6); // bpp
dirEntry.writeUInt32LE(imageData.length, 8);
dirEntry.writeUInt32LE(6 + 16, 12);

const outFile = path.join(__dirname, 'app.ico');
fs.writeFileSync(outFile, Buffer.concat([icoHeader, dirEntry, imageData]));
console.log('Generated icon:', outFile);
