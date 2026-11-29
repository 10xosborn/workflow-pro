// The fixtures and the state pages (apps/mobile/src/dev) never reach a release build (PLAN.md,
// section 2, fixtures mode). Only the dev-only routes in src/app/__states reach them, through
// `__DEV__ ? require(...) : ...`, which a release build folds away. `npm run release:check` proves
// that for the web export; this guards the same rule for the files the web export doesn't see, such
// as a future `.native.tsx`.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const src = join(dirname(fileURLToPath(import.meta.url)), '..', 'apps', 'mobile', 'src');
const files = readdirSync(src, { recursive: true, encoding: 'utf8' })
  .map((name) => name.replaceAll('\\', '/'))
  .filter((name) => /\.tsx?$/.test(name) && !name.includes('__tests__/') && !name.startsWith('dev/'));
const read = (name) => readFileSync(join(src, name), 'utf8');

const reachesDev = /(from\s+|require\(\s*|import\(\s*)['"](@\/dev\/|(\.\.?\/)+dev\/)/;
const staticImport = /import[^;]*from\s+['"]@\/dev\//;
const foldedRequire = /__DEV__\s*\?\s*require\(\s*['"]@\/dev\//;

describe('the dev-only folder', () => {
  it('can tell an import of it from other imports', () => {
    assert.equal(reachesDev.test("import { sample } from '@/dev/sample-copy';"), true);
    assert.equal(reachesDev.test("const page = require('../../dev/pages/ApprovalPage');"), true);
    assert.equal(reachesDev.test("import { colors } from '@/theme/tokens';"), false);
  });

  it('is reached only from the dev-only state routes', () => {
    assert.ok(files.length > 0, 'found no app source files');
    assert.deepEqual(files.filter((name) => !name.startsWith('app/__states/') && reachesDev.test(read(name))), []);
  });

  it('is reached from the state routes only through a require that a release build folds away', () => {
    const routes = files.filter((name) => name.startsWith('app/__states/'));
    assert.ok(routes.length > 0, 'found no state routes');
    const unguarded = routes.filter((name) => {
      const text = read(name);
      return staticImport.test(text) || (text.includes('@/dev/') && !foldedRequire.test(text));
    });
    assert.deepEqual(unguarded, []);
  });
});
