// The release web export check (PLAN.md, section 2, fixtures mode; section 16, CI):
//   npm run release:check
// Exports apps/mobile for the web as a release build with source maps, then fails if any dev-only
// file (apps/mobile/src/dev: the fixtures and the state pages) went into it. The export is also the
// web export smoke test: it fails when the app no longer bundles.
import { readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

import { mobileDir, runExpo } from './lib/expo-cli.mjs';
import { appFilesIn, releaseExportProblem } from './lib/release-export.mjs';

function fail({ code, message, files = [], fix }) {
  console.error(`error[${code}]: ${message}`);
  for (const file of files) console.error(`  ${file}`);
  console.error(`fix: ${fix}`);
  process.exit(1);
}

const outDir = join(mobileDir, 'dist');
rmSync(outDir, { recursive: true, force: true });

// A release never runs in fixtures mode, whatever this shell has set.
const env = { ...process.env, EXPO_NO_TELEMETRY: '1' };
delete env.EXPO_PUBLIC_APP_ENV;
const exitCode = await new Promise((resolve) => {
  runExpo(['export', '--platform', 'web', '--source-maps', '--output-dir', 'dist'], env)
    .on('error', () => resolve(1))
    .on('exit', (code) => resolve(code ?? 1));
});
if (exitCode !== 0) {
  fail({
    code: 'web_export_failed',
    message: 'the release web export failed (Expo printed why, above)',
    fix: 'run `npm run release:check` and fix the first error Expo prints',
  });
}

const maps = readdirSync(outDir, { recursive: true })
  .filter((name) => name.endsWith('.map'))
  .map((name) => JSON.parse(readFileSync(join(outDir, name), 'utf8')));
const problem = releaseExportProblem(maps);
if (problem) fail(problem);
console.log(`release web export: ${appFilesIn(maps).length} app files bundled, none from src/dev`);
