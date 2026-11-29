import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { functionSignatures, signatureChanges } from './rpc-signatures.mjs';

// The generated types' shape, cut down: a public schema with its Functions block before Enums.
const types = (functions) => `export type Database = {
  "public": {
          Tables: {
            [_ in never]: never
          }
          Functions: {
${functions}
          }
          Enums: {
            [_ in never]: never
          }
        }
}`;

const switchRole = `            "switch_role":
{ Args: { "p_role": Database["public"]['Enums']["app_role"] }; Returns: {
              "id": string
            } }`;
const confirmAge = `"confirm_age":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           }`;

describe('the RPC signature check', () => {
  it('reads each function and what it takes and returns', () => {
    const found = functionSignatures(types(`${confirmAge},\n${switchRole}`));
    assert.deepEqual([...found.keys()], ['confirm_age', 'switch_role']);
    assert.equal(found.get('confirm_age'), '{Args:Record<PropertyKey,never>;Returns:undefined}');
  });

  it('finds no functions where there are none', () => {
    assert.equal(functionSignatures(types('            [_ in never]: never')).size, 0);
    assert.equal(functionSignatures('not the generated types').size, 0);
  });

  it('lets a pull request add a function, and ignores a change of spacing only', () => {
    const base = types(switchRole);
    const head = types(`${confirmAge},\n${switchRole.replace(/\n\s+/g, '\n  ')}`);
    assert.deepEqual(signatureChanges(base, head), []);
  });

  it('catches a function whose arguments or return changed in place, and one removed', () => {
    const base = types(`${confirmAge},\n${switchRole}`);
    const head = types(switchRole.replace('"p_role"', '"p_new_role"'));
    assert.deepEqual(signatureChanges(base, head), [
      { name: 'confirm_age', kind: 'removed' },
      { name: 'switch_role', kind: 'changed' },
    ]);
  });

  // A column added to the table an RPC returns, as slice 1.2's on profiles: switch_role returns
  // a profile, and gains its new fields.
  const withLanguages = switchRole.replace('"id": string', '"id": string,\n"languages": (string)[],\n"role": Database["public"][\'Enums\']["app_role"] | null');

  it('lets a return gain fields, as a column added to the table it returns does', () => {
    assert.deepEqual(signatureChanges(types(switchRole), types(withLanguages)), []);
  });

  it('still catches a return field that changed or went, and new arguments with new fields', () => {
    assert.deepEqual(signatureChanges(types(switchRole), types(withLanguages.replace('"id": string', '"id": number'))), [{ name: 'switch_role', kind: 'changed' }]);
    assert.deepEqual(signatureChanges(types(withLanguages), types(switchRole)), [{ name: 'switch_role', kind: 'changed' }]);
    assert.deepEqual(signatureChanges(types(switchRole), types(withLanguages.replace('"p_role"', '"p_new_role"'))), [{ name: 'switch_role', kind: 'changed' }]);
  });

  it("treats a return that isn't an object as changed whenever its text does", () => {
    assert.deepEqual(signatureChanges(types(confirmAge), types(confirmAge.replace('undefined', 'string'))), [{ name: 'confirm_age', kind: 'changed' }]);
  });
});
