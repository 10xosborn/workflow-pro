// The Bond mark (DESIGN.md, Logo and App Icon), drawn to PNG with no dependencies beyond Node.
import { deflateSync } from 'node:zlib';

// On a 120-unit grid: two lower blocks and a top block of the same size, 48 by 28 with a 6 corner
// radius. Every gap is 4. The mark's own box is 100 by 60 units, centred on (60, 60).
export const block = { width: 48, height: 28, radius: 6 };
export const blocks = {
  lower: [
    { x: 10, y: 62 },
    { x: 62, y: 62 },
  ],
  top: [{ x: 36, y: 30 }],
};
const centre = 60;
// Half the mark's diagonal in grid units: the distance from its centre to a corner of its box.
export const markHalfDiagonal = Math.hypot(50, 30);

const rgb = (colour) => [1, 3, 5].map((at) => Number.parseInt(colour.slice(at, at + 2), 16));

function insideBlock(u, v, { x, y }) {
  const { width, height, radius } = block;
  if (u < x || u > x + width || v < y || v > y + height) return false;
  const dx = Math.max(x + radius - u, 0, u - (x + width - radius));
  const dy = Math.max(y + radius - v, 0, v - (y + height - radius));
  return dx * dx + dy * dy <= radius * radius;
}

/**
 * Draws the mark, centred, into RGBA pixels. `scale` is pixels per grid unit. Without `background`
 * the rest is transparent. Each pixel takes 4 by 4 samples, so the corners are smooth.
 */
export function drawMark({ width, height, scale, background, lower, top }) {
  const pixels = Buffer.alloc(width * height * 4);
  const [bgR, bgG, bgB] = background ? rgb(background) : [0, 0, 0];
  const bgA = background ? 1 : 0;
  const lowerRgb = rgb(lower);
  const topRgb = rgb(top);
  const samples = 4;
  // Pixels outside the mark's box (plus one) only need the background.
  const left = Math.floor(width / 2 - 51 * scale);
  const right = Math.ceil(width / 2 + 51 * scale);
  const above = Math.floor(height / 2 - 31 * scale);
  const below = Math.ceil(height / 2 + 31 * scale);

  for (let py = 0; py < height; py += 1) {
    for (let px = 0; px < width; px += 1) {
      let onLower = 0;
      let onTop = 0;
      if (px >= left && px <= right && py >= above && py <= below) {
        for (let sy = 0; sy < samples; sy += 1) {
          for (let sx = 0; sx < samples; sx += 1) {
            const u = centre + (px + (sx + 0.5) / samples - width / 2) / scale;
            const v = centre + (py + (sy + 0.5) / samples - height / 2) / scale;
            if (blocks.lower.some((b) => insideBlock(u, v, b))) onLower += 1;
            else if (blocks.top.some((b) => insideBlock(u, v, b))) onTop += 1;
          }
        }
      }
      const a = onLower / (samples * samples);
      const b = onTop / (samples * samples);
      const rest = (1 - a - b) * bgA;
      const alpha = a + b + rest;
      const at = (py * width + px) * 4;
      if (alpha > 0) {
        pixels[at] = Math.round((lowerRgb[0] * a + topRgb[0] * b + bgR * rest) / alpha);
        pixels[at + 1] = Math.round((lowerRgb[1] * a + topRgb[1] * b + bgG * rest) / alpha);
        pixels[at + 2] = Math.round((lowerRgb[2] * a + topRgb[2] * b + bgB * rest) / alpha);
      }
      pixels[at + 3] = Math.round(alpha * 255);
    }
  }
  return pixels;
}

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(bytes) {
  let c = 0xffffffff;
  for (const byte of bytes) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

/** Encodes RGBA pixels as a PNG file: 8 bits a channel, no filtering, deflated. */
export function encodePng(width, height, pixels) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bits per channel
  header[9] = 6; // RGBA
  const stride = width * 4;
  const rows = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) pixels.copy(rows, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/**
 * Every icon and splash file the app and the admin panel use, with DESIGN.md's colours: on blue,
 * the lower blocks are white and the top block orange; the monochrome icon is one colour.
 * `safeRadius` is the radius, in pixels, of the circle no launcher mask clips (Android: 66 dp of
 * the 108 dp layer); the mark must fit inside it.
 */
export function iconSpecs({ blue, orange, white }) {
  return [
    // The app icon and iOS's 1024 px master: the mark on blue, with clear space all round.
    { file: 'apps/mobile/assets/images/icon.png', width: 1024, height: 1024, scale: 6.4, background: blue, lower: white, top: orange },
    // Android's adaptive icon: this layer sits on app.json's blue backgroundColor.
    { file: 'apps/mobile/assets/images/android-icon-foreground.png', width: 512, height: 512, scale: 2.5, lower: white, top: orange, safeRadius: (512 * 33) / 108 },
    // Android 13 themed icons: one colour, which the system tints.
    { file: 'apps/mobile/assets/images/android-icon-monochrome.png', width: 432, height: 432, scale: 2.1, lower: white, top: white, safeRadius: (432 * 33) / 108 },
    // The splash image: the mark alone with a unit of margin, on app.json's blue splash background.
    { file: 'apps/mobile/assets/images/splash-icon.png', width: 612, height: 372, scale: 6, lower: white, top: orange },
    // The web build's favicon, and the admin panel's (Next.js reads app/icon.png).
    { file: 'apps/mobile/assets/images/favicon.png', width: 48, height: 48, scale: 0.36, background: blue, lower: white, top: orange },
    { file: 'apps/admin/app/icon.png', width: 64, height: 64, scale: 0.48, background: blue, lower: white, top: orange },
  ];
}
