// The settings the migrations seed and the rules in packages/shared agree (P3 build sheet, step 1;
// PLAN.md section 4.2): every seeded key has a rule, every rule has a seeded value, and every value
// passes its rule, so the admin command that changes a value (slice 1.11) starts from valid ones.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { checkSetting, isSettingKey, settingKeys } from '../../packages/shared/src/settings.ts';

const migrations = join(import.meta.dirname, '..', '..', 'supabase', 'migrations');

/** Every `insert into public.settings (key, value) values (...)` row across the migrations, in order. */
function seededSettings() {
  const seeded = new Map();
  for (const file of readdirSync(migrations).filter((name) => name.endsWith('.sql')).sort()) {
    const sql = readFileSync(join(migrations, file), 'utf8');
    for (const block of sql.matchAll(/insert into public\.settings \(key, value\) values([\s\S]*?);/g)) {
      for (const row of block[1].matchAll(/\('([a-z][a-z0-9_]*)', '([^']*)'\)/g)) {
        seeded.set(row[1], JSON.parse(row[2]));
      }
    }
  }
  return seeded;
}

test('the migrations seed settings', () => {
  assert.ok(seededSettings().size > 0, 'no settings rows were found in the migrations');
});

test('every seeded setting has a rule, and its value passes the rule', () => {
  for (const [key, value] of seededSettings()) {
    assert.ok(isSettingKey(key), `${key} has no rule in packages/shared/src/settings.ts`);
    const checked = checkSetting(key, value);
    assert.ok(checked.ok, `${key}: ${checked.ok ? '' : checked.problem}`);
  }
});

test('every rule has a seeded value', () => {
  const seeded = seededSettings();
  for (const key of settingKeys) assert.ok(seeded.has(key), `${key} has a rule but no seeded value`);
});

test('a value outside its range is refused with a reason', () => {
  const tooTight = checkSetting('geofence_m_pilot', 5);
  assert.equal(tooTight.ok, false);
  const notWhole = checkSetting('accuracy_threshold_m', 12.5);
  assert.equal(notWhole.ok, false);
  assert.deepEqual(checkSetting('fix_time_models', ['itel A70']), { ok: true, value: ['itel A70'] });
});
