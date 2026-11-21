// Each state machine's `*_transitions` table, as the migrations seed it, equals its mirror in
// packages/shared/src/transitions.ts (PLAN.md section 3; DX-21), so the screens never offer a move
// the database refuses. A change to either side fails here until the other matches.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { allows, movesFrom, transitions } from '../../packages/shared/src/transitions.ts';

const migrations = join(import.meta.dirname, '..', '..', 'supabase', 'migrations');

/** Every seeded `<machine>_transitions` row across the migrations, as "from>to:command@actor" strings. */
function seededTransitions() {
  const seeded = new Map();
  for (const file of readdirSync(migrations).filter((name) => name.endsWith('.sql')).sort()) {
    const sql = readFileSync(join(migrations, file), 'utf8');
    const inserts = sql.matchAll(/insert into public\.([a-z_]+)_transitions \(from_state, to_state, command, actor\) values([\s\S]*?);/g);
    for (const [, machine, rows] of inserts) {
      const moves = seeded.get(machine) ?? [];
      for (const [, from, to, command, actor] of rows.matchAll(/\('([a-z_]+)', '([a-z_]+)', '([a-z_]+)', '([a-z_]+)'\)/g)) {
        moves.push(`${from}>${to}:${command}@${actor}`);
      }
      seeded.set(machine, moves);
    }
  }
  return seeded;
}

const asStrings = (moves) => moves.map(({ from, to, command, actor }) => `${from}>${to}:${command}@${actor}`).sort();

test('every machine the migrations seed has a mirror, and every mirror a table', () => {
  assert.deepEqual([...seededTransitions().keys()].sort(), Object.keys(transitions).sort());
});

test('each mirror holds exactly its table\'s rows', () => {
  for (const [machine, moves] of seededTransitions()) {
    assert.deepEqual(asStrings(transitions[machine]), [...moves].sort(), `${machine}_transitions and its mirror differ`);
  }
});

test('the helpers read the mirror', () => {
  assert.equal(allows('site_pin', 'proposed', 'confirm_site_pin'), true);
  assert.equal(allows('site_pin', 'none', 'confirm_site_pin'), false);
  assert.deepEqual(
    movesFrom('photo_spot', 'proposed', 'org_approver').map((move) => move.to),
    ['live', 'rejected'],
  );
  assert.deepEqual(movesFrom('review_item', 'open', 'site_lead'), []);
});
