import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { appFilesIn, releaseExportProblem } from './release-export.mjs';

const map = (...sources) => ({ version: 3, sources, mappings: '' });
const app = ['/repo/apps/mobile/src/app/_layout.tsx', '/repo/apps/mobile/src/app/index.tsx', '/repo/node_modules/react/index.js'];

describe('the release export check', () => {
  it('passes an export of the app with no dev-only file in it', () => {
    assert.equal(releaseExportProblem([map(...app)]), null);
  });

  it('names each dev-only file that went into the export, once', () => {
    const problem = releaseExportProblem([
      map(...app, '/repo/apps/mobile/src/dev/fixtures/approval.ts'),
      map('/repo/apps/mobile/src/dev/pages/ApprovalPage.tsx', '/repo/apps/mobile/src/dev/fixtures/approval.ts'),
    ]);
    assert.equal(problem?.code, 'dev_files_in_release');
    assert.deepEqual(problem.files, ['/repo/apps/mobile/src/dev/fixtures/approval.ts', '/repo/apps/mobile/src/dev/pages/ApprovalPage.tsx']);
  });

  it('reads Windows paths', () => {
    const problem = releaseExportProblem([map('C:\\repo\\apps\\mobile\\src\\app\\_layout.tsx', 'C:\\repo\\apps\\mobile\\src\\dev\\sample-copy.ts')]);
    assert.deepEqual(problem?.files, ['C:/repo/apps/mobile/src/dev/sample-copy.ts']);
  });

  it('ignores a package that happens to have a src/dev folder', () => {
    assert.equal(releaseExportProblem([map(...app, '/repo/node_modules/some-lib/src/dev/index.js')]), null);
  });

  it('refuses to pass an export it could not read: no source maps, or maps without the app in them', () => {
    assert.equal(releaseExportProblem([])?.code, 'no_source_maps');
    assert.equal(releaseExportProblem([map('/repo/node_modules/react/index.js')])?.code, 'source_maps_unreadable');
  });

  it('reads the indexed source maps Expo writes, where each section has its own map', () => {
    const indexed = (...sources) => ({ version: 3, sections: sources.map((source, line) => ({ offset: { line, column: 0 }, map: map(source) })) });
    assert.equal(releaseExportProblem([indexed(...app)]), null);
    assert.deepEqual(releaseExportProblem([indexed(...app, '/apps/mobile/src/dev/pages/StatePickerPage.tsx')])?.files, [
      '/apps/mobile/src/dev/pages/StatePickerPage.tsx',
    ]);
  });

  it("lists the app's own files once each, sorted, without packages or bundler-made modules", () => {
    const bundlerMade = ['/apps/mobile/src/app?ctx=fbaa434b', ' shim:react-native-web/dist/exports/AppRegistry/index.js'];
    assert.deepEqual(appFilesIn([map(...app, ...bundlerMade), map('/repo/apps/mobile/src/app/index.tsx', '/repo/packages/shared/src/time.ts')]), [
      '/repo/apps/mobile/src/app/_layout.tsx',
      '/repo/apps/mobile/src/app/index.tsx',
      '/repo/packages/shared/src/time.ts',
    ]);
  });
});
