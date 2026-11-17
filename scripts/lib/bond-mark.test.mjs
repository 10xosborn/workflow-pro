import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';

import { block, blocks, drawMark, encodePng, iconSpecs, markHalfDiagonal } from './bond-mark.mjs';
import { buildTokens, readFrontMatter } from './tokens.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

const colours = { blue: '#004E89', orange: '#FF6B35', white: '#FFFFFF' };
const at = (pixels, width, x, y) => [...pixels.subarray((y * width + x) * 4, (y * width + x) * 4 + 4)];
// The pixel at grid point (u, v), for a mark drawn centred at `scale` pixels per unit.
const pixelAt = (spec, u, v) => [Math.floor(spec.width / 2 + (u - 60) * spec.scale), Math.floor(spec.height / 2 + (v - 60) * spec.scale)];

describe('the Bond mark', () => {
  const spec = { width: 240, height: 240, scale: 2, background: colours.blue, lower: colours.white, top: colours.orange };
  const pixels = drawMark(spec);
  const colourAt = (u, v) => at(pixels, spec.width, ...pixelAt(spec, u, v));

  it('draws white lower blocks and an orange top block on blue, as DESIGN.md sets for blue', () => {
    assert.deepEqual(colourAt(34, 76), [255, 255, 255, 255]);
    assert.deepEqual(colourAt(86, 76), [255, 255, 255, 255]);
    assert.deepEqual(colourAt(60, 44), [255, 107, 53, 255]);
    assert.deepEqual(colourAt(5, 5), [0, 78, 137, 255]);
  });

  it('keeps the 4-unit gaps open between the blocks', () => {
    assert.deepEqual(colourAt(60, 76), [0, 78, 137, 255]);
    assert.deepEqual(colourAt(40, 60), [0, 78, 137, 255]);
  });

  it('rounds the corners and leaves the rest transparent when there is no background', () => {
    const clear = drawMark({ ...spec, background: undefined });
    const [x, y] = pixelAt(spec, blocks.lower[0].x + 0.2, blocks.lower[0].y + 0.2);
    assert.equal(at(clear, spec.width, x, y)[3], 0, 'the very corner of a block is cut away');
    assert.equal(at(clear, spec.width, 2, 2)[3], 0);
    assert.equal(block.radius, 6);
  });
});

describe('the icon files', () => {
  it('keep the mark inside each launcher safe zone', () => {
    for (const spec of iconSpecs(colours).filter((entry) => entry.safeRadius)) {
      assert.ok(markHalfDiagonal * spec.scale <= spec.safeRadius, `${spec.file} reaches past its safe zone`);
    }
  });

  it('give the splash image the whole mark, with room around it', () => {
    const splash = iconSpecs(colours).find((entry) => entry.file.endsWith('splash-icon.png'));
    assert.ok(splash.width >= 100 * splash.scale && splash.height >= 60 * splash.scale);
  });

  it('are valid PNGs with the right size', () => {
    const png = encodePng(3, 2, Buffer.alloc(3 * 2 * 4, 200));
    assert.deepEqual([...png.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    assert.equal(png.readUInt32BE(16), 3);
    assert.equal(png.readUInt32BE(20), 2);
    const dataLength = png.readUInt32BE(33);
    const rows = inflateSync(png.subarray(41, 41 + dataLength));
    assert.equal(rows.length, (3 * 4 + 1) * 2);
  });
});

describe('app.json', () => {
  it("puts the splash and the Android icon on DESIGN.md's blue, the colour the icons are drawn for", () => {
    const { colors } = buildTokens(readFrontMatter(readFileSync(join(root, 'DESIGN.md'), 'utf8')));
    const { expo } = JSON.parse(readFileSync(join(root, 'apps', 'mobile', 'app.json'), 'utf8'));
    const splash = expo.plugins.find((plugin) => Array.isArray(plugin) && plugin[0] === 'expo-splash-screen')[1];

    assert.deepEqual(
      [expo.android.adaptiveIcon.backgroundColor, splash.backgroundColor, splash.dark.backgroundColor],
      [colors.blue, colors.blue, colors.blue],
    );
  });
});
