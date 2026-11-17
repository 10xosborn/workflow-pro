// What `npm run release:check` looks for in a release web export (PLAN.md, section 2, fixtures
// mode). The export's source maps list every file that went into the bundle, so a dev-only file
// shows up by its path, whether or not it carries a marker.

const posix = (path) => path.trim().replaceAll('\\', '/');
// A file of the app or of a workspace package: under a src folder, not from node_modules, and not a
// bundler-made module such as `src/app?ctx=...` or `shim:react-native-web/...`.
const appFile = (path) => /(^|\/)src\//.test(path) && !/(^|\/)node_modules\//.test(path) && !path.includes('?');

// The dev-only folder: the fixtures and the state pages (apps/mobile/src/dev).
const devFile = /(^|\/)src\/dev\//;
// A file every export of the app holds. Maps that don't list it aren't being read the way this
// check expects, and a clean result from them would mean nothing.
const rootLayout = /(^|\/)src\/app\/_layout\.tsx$/;

// A source map lists its files in `sources`; an indexed map, which Expo writes, lists them in each
// of its sections' maps.
const sourcesOf = (map) => [...(map.sources ?? []), ...(map.sections ?? []).flatMap((section) => (section.map ? sourcesOf(section.map) : []))];

/** The app's own files in an export, from its source maps, sorted. */
export function appFilesIn(maps) {
  return [...new Set(maps.flatMap(sourcesOf).map(posix).filter(appFile))].sort();
}

/**
 * Checks a release export's source maps. Returns null when the export is clean; otherwise the
 * problem, with its `error[<code>]` code, a message, the files at fault and the fix.
 */
export function releaseExportProblem(maps) {
  if (maps.length === 0) {
    return {
      code: 'no_source_maps',
      message: 'the export wrote no source maps, so nothing could be checked',
      files: [],
      fix: 'export with `--source-maps`, as scripts/release-check.mjs does',
    };
  }
  const files = appFilesIn(maps);
  if (!files.some((file) => rootLayout.test(file))) {
    return {
      code: 'source_maps_unreadable',
      message: "the source maps don't list src/app/_layout.tsx, so they can't be read the way this check expects",
      files: [],
      fix: 'see how Expo now writes the paths in `sources`, and update the patterns in scripts/lib/release-export.mjs',
    };
  }
  const dev = files.filter((file) => devFile.test(file));
  if (dev.length > 0) {
    return {
      code: 'dev_files_in_release',
      message: 'dev-only files went into the release web export:',
      files: dev,
      fix: 'reach src/dev only from a route file, through `__DEV__ ? require(...) : BackToStart` as in src/app/__states',
    };
  }
  return null;
}
