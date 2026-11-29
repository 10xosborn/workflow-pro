// Writes apps/mobile/src/theme/tokens.ts from DESIGN.md's front matter.
//   npm run tokens          write the file
//   npm run tokens:check    exit 1 if the file doesn't match DESIGN.md (CI)
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { TokenError, tokensSource } from './lib/tokens.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tokensPath = 'apps/mobile/src/theme/tokens.ts';
const tokensFile = join(root, ...tokensPath.split('/'));

function readTokensFile() {
  try {
    return readFileSync(tokensFile, 'utf8').replace(/\r\n/g, '\n');
  } catch {
    return '';
  }
}

try {
  const source = tokensSource(readFileSync(join(root, 'DESIGN.md'), 'utf8'));
  if (process.argv.includes('--check')) {
    if (readTokensFile() !== source) {
      console.error(`error[tokens_drift] ${tokensPath} doesn't match DESIGN.md's front matter`);
      console.error('fix: npm run tokens');
      process.exit(1);
    }
    console.log(`${tokensPath} matches DESIGN.md`);
  } else {
    writeFileSync(tokensFile, source);
    console.log(`Wrote ${tokensPath}`);
  }
} catch (error) {
  if (!(error instanceof TokenError)) throw error;
  console.error(`error[${error.code}] ${error.message}`);
  console.error("fix: correct DESIGN.md's front matter, then run npm run tokens");
  process.exit(1);
}
