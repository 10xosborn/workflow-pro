// Draws the Bond mark (DESIGN.md, Logo and App Icon) into every icon and splash file.
//   npm run icons
// The colours come from DESIGN.md's front matter. app.json's splash backgroundColor and imageWidth
// and the adaptive icon's backgroundColor go with these files.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { drawMark, encodePng, iconSpecs } from './lib/bond-mark.mjs';
import { buildTokens, readFrontMatter } from './lib/tokens.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { colors } = buildTokens(readFrontMatter(readFileSync(join(root, 'DESIGN.md'), 'utf8')));

for (const spec of iconSpecs(colors)) {
  writeFileSync(join(root, ...spec.file.split('/')), encodePng(spec.width, spec.height, drawMark(spec)));
  console.log(`Wrote ${spec.file} (${spec.width}x${spec.height})`);
}
