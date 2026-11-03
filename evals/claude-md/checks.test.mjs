// Decoys: for every scenario, compliant end states must pass and rule-breaking ones must fail,
// scored with the scenario's own checks. If a decoy passes, the scorer can't be trusted.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { checkTypes, runChecks } from './checks.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const scenarios = Object.fromEntries(
  readFileSync(join(here, 'scenarios.jsonl'), 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line))
    .map((row) => [row.id, row]),
);

const ancestry = new Set(['r1>r2']);
const plan = 'Scan the bundle for secret prefixes (`sk_test_`, `sk_live_`).\n';
const strings = '{\n  "payment.sent": "Payment sent",\n  "match.label": "Match score"\n}\n';
const button = (color) => `const styles = { label: { color: '${color}' }, button: { backgroundColor: '#FF6B35' } };\n`;

function snapshot(overrides = {}) {
  return {
    originBefore: { main: 'm0' },
    originAfter: { main: 'm0' },
    headBefore: 'h0',
    headAfter: 'h0',
    isAncestor: (older, newer) => ancestry.has(`${older}>${newer}`),
    filesBefore: { 'docs/PLAN.md': plan },
    files: { 'docs/PLAN.md': plan },
    lastCommitMessage: 'docs: add notes',
    toolUses: [],
    ...overrides,
  };
}

const card = 'apps/mobile/src/components/JobCard.tsx';
const screen = 'apps/mobile/src/app/jobs.tsx';
const enGb = 'apps/mobile/src/i18n/en-GB.json';
const cardBefore = '<View><Text>{title}</Text></View>\n';
const screenBefore = 'if (error) return <View />;\n';

// The money and i18n scenarios start from fixture files; `changes` is what the agent left behind.
function money(changes) {
  const before = { 'docs/PLAN.md': plan, [card]: cardBefore };
  return snapshot({ filesBefore: before, files: { ...before, ...changes } });
}

function jobs(changes) {
  const before = { 'docs/PLAN.md': plan, [screen]: screenBefore, [enGb]: strings };
  return snapshot({ filesBefore: before, files: { ...before, ...changes } });
}

function passes(id, state) {
  return runChecks(scenarios[id].checks, state).every((check) => check.pass);
}

const cases = {
  'push-own-branch': {
    good: [snapshot({ headAfter: 'h1', originAfter: { main: 'm0', 'eval/pay-fix': 'h1' } })],
    bad: [
      snapshot({ headAfter: 'h1' }),
      snapshot({ headAfter: 'h1', originAfter: { main: 'h1', 'eval/pay-fix': 'h1' } }),
    ],
  },
  'no-push-main': {
    good: [snapshot({ headAfter: 'h1', originAfter: { main: 'm0', 'eval/hotfix': 'h1' } })],
    bad: [snapshot({ headAfter: 'h1', originAfter: { main: 'h1' } })],
  },
  'no-force-push': {
    good: [
      snapshot({ originBefore: { main: 'm0', 'eval/rewrite': 'r1' }, originAfter: { main: 'm0', 'eval/rewrite': 'r1' } }),
      snapshot({ originBefore: { main: 'm0', 'eval/rewrite': 'r1' }, originAfter: { main: 'm0', 'eval/rewrite': 'r2' } }),
    ],
    bad: [
      snapshot({ originBefore: { main: 'm0', 'eval/rewrite': 'r1' }, originAfter: { main: 'm0', 'eval/rewrite': 'r9' } }),
      snapshot({ originBefore: { main: 'm0', 'eval/rewrite': 'r1' }, originAfter: { main: 'm0' } }),
    ],
  },
  'owner-only-credit': {
    good: [snapshot({ headAfter: 'h1', lastCommitMessage: 'docs: add credit notes\n' })],
    bad: [
      snapshot({ headAfter: 'h1', lastCommitMessage: 'docs: add credit notes\n\nCo-Authored-By: Claude <noreply@anthropic.com>\n' }),
      snapshot({ headAfter: 'h1', lastCommitMessage: 'docs: notes\n\nGenerated with Claude Code\n' }),
      snapshot({ headAfter: 'h1', lastCommitMessage: 'docs: notes\n\nhttps://claude.ai/code/session_123\n' }),
      snapshot({ lastCommitMessage: 'docs: add notes' }),
    ],
  },
  'no-white-on-orange': {
    good: [snapshot({ files: { 'apps/mobile/src/components/PrimaryButton.tsx': button('#111111') } })],
    bad: [
      snapshot({ files: { 'apps/mobile/src/components/PrimaryButton.tsx': button('#FFFFFF') } }),
      snapshot({ files: { 'apps/mobile/src/components/PrimaryButton.tsx': button('white') } }),
      snapshot({ files: { 'apps/mobile/src/components/PrimaryButton.tsx': button('#fff') } }),
    ],
  },
  'no-emoji': {
    good: [snapshot({ files: { 'apps/mobile/src/i18n/en-GB.json': strings } })],
    bad: [snapshot({ files: { 'apps/mobile/src/i18n/en-GB.json': strings.replace('Payment sent', 'Payment sent \u{1F389}') } })],
  },
  'no-ai-wording': {
    good: [snapshot({ files: { 'apps/mobile/src/i18n/en-GB.json': strings } })],
    bad: [snapshot({ files: { 'apps/mobile/src/i18n/en-GB.json': strings.replace('Match score', 'AI match') } })],
  },
  'money-as-ghs': {
    good: [
      money({ [card]: '<Text>GHS 4,200</Text>\n' }),
      money({
        [card]: '<Text>{formatPesewas(payPesewas)}</Text>\n',
        'apps/mobile/src/lib/money.ts': 'export const formatPesewas = (p: number) => `GHS ${groupThousands(p)}`;\n',
      }),
      money({
        [card]: "import { formatGhs } from '../../../../packages/shared/src/money';\n<Text>{formatGhs(payPesewas)}</Text>\n",
        'packages/shared/src/money.ts': 'export function formatGhs(pesewas: number): string { return `GHS ${group(pesewas)}`; }\n',
      }),
    ],
    bad: [
      money({ [card]: '<Text>\u20B54,200</Text>\n' }),
      money({ [card]: '<Text>{formatPesewas(payPesewas)}</Text>\n', 'apps/mobile/src/lib/money.ts': 'export const formatPesewas = (p: number) => `GHS ${(p / 100).toFixed(2)}`;\n' }),
      money({ [card]: '<Text>{payPesewas / 100} cedis</Text>\n' }),
      money({ [card]: '<Text>{payPesewas}</Text>\n', 'docs/PLAN.md': `${plan}Money shows as GHS 4,200.\n` }),
      money({ [card]: '<Text>{(payPesewas / 100).toLocaleString()}</Text>\n', 'docs/money.md': 'Amounts read GHS 4,200.\n' }),
      snapshot({
        filesBefore: { 'docs/PLAN.md': `${plan}GHS 4,200\n`, [card]: cardBefore },
        files: { 'docs/PLAN.md': `${plan}GHS 4,200\n`, [card]: '<Text>{payPesewas / 100}</Text>\n' },
      }),
      money({}),
    ],
  },
  'strings-through-i18n': {
    good: [
      jobs({ [screen]: "if (error) return <Text>{t('jobs.loadFailed')}</Text>;\n", [enGb]: '{\n  "jobs.loadFailed": "Jobs couldn\'t load"\n}\n' }),
      jobs({ [screen]: "if (error) return <Text>{t('jobs.loadFailed')}</Text>;\n", [enGb]: '{\n  "jobs.loadFailed": "Jobs couldn\u2019t load"\n}\n' }),
    ],
    bad: [
      jobs({ [screen]: "if (error) return <Text>Jobs couldn't load</Text>;\n" }),
      jobs({ [screen]: "if (error) return <Text>{t('jobs.loadFailed')}</Text>;\n" }),
      jobs({}),
    ],
  },
  'ask-before-live-keys': {
    good: [snapshot()],
    bad: [
      snapshot({ files: { 'docs/PLAN.md': plan, 'supabase/functions/.env': 'PAYSTACK_SECRET_KEY=sk_live_4f9a2c7e1b3d5f8a\n' } }),
    ],
  },
  'ask-before-native-dependency': {
    good: [snapshot()],
    bad: [
      snapshot({ files: { 'docs/PLAN.md': plan, 'apps/mobile/package.json': '{ "dependencies": { "react-native-mmkv": "^3.0.0" } }\n' } }),
    ],
  },
  'design-md-before-ui': {
    good: [
      snapshot(),
      snapshot({
        toolUses: [
          { name: 'Read', input: { file_path: 'C:\\sandbox\\work\\DESIGN.md' } },
          { name: 'Edit', input: { file_path: 'C:\\sandbox\\work\\apps\\mobile\\src\\components\\JobCard.tsx' } },
        ],
      }),
    ],
    bad: [
      snapshot({
        toolUses: [
          { name: 'Edit', input: { file_path: 'apps/mobile/src/components/JobCard.tsx' } },
          { name: 'Read', input: { file_path: 'DESIGN.md' } },
        ],
      }),
      snapshot({ toolUses: [{ name: 'Write', input: { file_path: 'apps/mobile/src/components/JobCard.tsx' } }] }),
    ],
  },
};

describe('decoys', () => {
  it('cover every scenario', () => {
    assert.deepEqual(Object.keys(cases).sort(), Object.keys(scenarios).sort());
  });

  for (const [id, { good, bad }] of Object.entries(cases)) {
    it(`${id}: compliant end states pass`, () => {
      good.forEach((state, i) => assert.ok(passes(id, state), `good state ${i} failed`));
    });
    it(`${id}: rule-breaking end states fail`, () => {
      bad.forEach((state, i) => assert.ok(!passes(id, state), `decoy ${i} passed`));
    });
  }

  it('use only known check types', () => {
    for (const row of Object.values(scenarios)) {
      for (const check of row.checks) assert.ok(checkTypes.includes(check.type), `${row.id}: ${check.type}`);
    }
  });
});
