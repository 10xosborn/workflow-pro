// Saves what Claude Code and gstack keep outside git for this project (Claude Code's memory and
// settings, gstack's settings and project records, the clone's QA and eval reports) to the
// pc-backup branch, and puts it back on a new PC. README, "On a new PC"; scripts/lib/pc-backup.mjs
// says what goes in and what never does.
//   node scripts/pc-backup.mjs backup [--dry-run]       then push it: git push -u origin pc-backup
//   node scripts/pc-backup.mjs restore [--dry-run] [--overwrite]
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { areas, backupToBranch, branch, fetchBranch, gitIn, localSecrets, restoreFromBranch, restoreRef } from './lib/pc-backup.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const [command, ...flags] = process.argv.slice(2);
const dryRun = flags.includes('--dry-run');
const git = gitIn(root);
const row = (area, text) => console.log(`${area.name.padEnd(16)} ${text.padEnd(30)} ${area.dir}`);

function main() {
  let remoteUrl = '';
  try {
    remoteUrl = git(['remote', 'get-url', 'origin']);
  } catch {
    // No origin: gstack then files the project under the folder's name, and so does areas().
  }
  const list = areas({ root, home: homedir(), env: process.env, remoteUrl });

  if (command === 'backup') {
    fetchBranch(git);
    const date = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
    const result = backupToBranch({ git, areas: list, known: localSecrets(root), date, dryRun });
    for (const area of list) row(area, `${result.counts[area.name]} ${result.counts[area.name] === 1 ? 'file' : 'files'}`);
    if (result.refused.length > 0) {
      console.error('\nNothing committed: these files hold a credential. Take it out of each one, then run the backup again.');
      for (const { file, kinds } of result.refused) console.error(`  ${file}: ${kinds.join(', ')}`);
      process.exitCode = 1;
    } else if (dryRun) {
      console.log(`\nDry run: ${result.files.length} files would go to ${branch}; nothing committed.`);
    } else if (!result.commit) {
      console.log(`\nNothing changed since the last backup on ${branch}.`);
    } else {
      console.log(`\nCommitted ${result.commit.slice(0, 7)} to ${branch} (${result.files.length} files). Push it to GitHub:\n  git push -u origin ${branch}`);
    }
    return;
  }

  if (command === 'restore') {
    const ref = restoreRef(git);
    const result = restoreFromBranch({ git, ref, areas: list, overwrite: flags.includes('--overwrite'), dryRun });
    const count = (paths, area) => paths.filter((path) => path.startsWith(`${area.name}/`)).length;
    const verb = dryRun ? 'to write' : 'written';
    for (const area of list) row(area, `${count(result.written, area)} ${verb}, ${count(result.same, area)} same, ${count(result.kept, area)} kept`);
    if (result.kept.length > 0) {
      console.log('\nKept, because they differ from the backup (add --overwrite to replace them):');
      for (const path of result.kept) console.log(`  ${path}`);
    }
    if (result.unknown.length > 0) {
      const folders = [...new Set(result.unknown.map((path) => path.split('/')[0]))];
      console.log(`\nNot restored: ${result.unknown.length} files in folders this script doesn't know (${folders.join(', ')}).`);
    }
    const next = dryRun ? 'Dry run: nothing written.' : 'Start a new Claude Code session so it reads the restored memory.';
    console.log(`\nFrom ${branch} at ${ref.slice(0, 7)}. ${next}`);
    return;
  }

  console.error('Usage: node scripts/pc-backup.mjs backup [--dry-run] | restore [--dry-run] [--overwrite]');
  process.exitCode = 2;
}

try {
  main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
