// Checks .claude/settings.json against the project's rules: commits credit only the owner,
// no-prompt pushes go to this repo's origin only, and D-DENY's deny rules stay in place.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const settings = JSON.parse(readFileSync(join(root, '.claude', 'settings.json'), 'utf8'));
const allow = settings.permissions?.allow ?? [];
const deny = settings.permissions?.deny ?? [];

const pushRules = ['Bash(git push)', 'Bash(git push origin *)', 'Bash(git push -u origin *)'];

const denyRules = [
  'Bash(npm run promote:prod*)',
  'Bash(eas update)',
  'Bash(eas update *)',
  'Bash(eas update:republish*)',
  'Bash(eas update:roll*)',
  'Bash(npx eas-cli* update)',
  'Bash(npx eas-cli* update *)',
  'Bash(npx eas-cli* update:republish*)',
  'Bash(npx eas-cli* update:roll*)',
  'Bash(gh workflow run *)',
  'Bash(gh api *dispatches*)',
  'Bash(supabase db reset *--linked*)',
  'Bash(supabase db reset *--db-url*)',
  'Bash(npx supabase db reset *--linked*)',
  'Bash(npx supabase db reset *--db-url*)',
];

describe('.claude/settings.json', () => {
  it('credits only the owner in commits and PRs', () => {
    assert.deepEqual(settings.attribution, { commit: '', pr: '', sessionUrl: false });
  });

  it('allows no-prompt pushes to origin only', () => {
    const allowedPushes = allow.filter((rule) => rule.startsWith('Bash(git push'));
    assert.deepEqual([...allowedPushes].sort(), [...pushRules].sort());
  });

  it('allows no arbitrary commands', () => {
    const broad = /^Bash(\((\*|(bash|sh|zsh|pwsh|powershell|cmd|node|npx|bunx?|deno|python3?)( \*)?)\))?$/;
    for (const rule of allow) {
      assert.doesNotMatch(rule, broad, `${rule} would let any command run without a prompt`);
    }
  });

  it("keeps D-DENY's deny rules", () => {
    for (const rule of denyRules) {
      assert.ok(deny.includes(rule), `missing deny rule ${rule}`);
    }
  });

  it('allows nothing it also denies', () => {
    for (const rule of allow) {
      assert.ok(!deny.includes(rule), `${rule} is both allowed and denied`);
    }
  });

  it('has no autoMode block, which Claude Code ignores in project settings', () => {
    assert.equal(settings.autoMode, undefined);
  });
});
