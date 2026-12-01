import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { devChanges, hostedConfig } from './hosted-config.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

describe('the hosted copy of config.toml', () => {
  it('takes out a section with its subsections, and nothing else', () => {
    const toml = ['[a]', 'x = 1', '[a.b]', 'y = 2', '[a.b.c]', 'z = 3', '[a.bee]', 'w = 4', '[d]', 'v = 5'].join('\n');
    assert.equal(hostedConfig(toml, { drop: ['a.b'], set: {} }), ['[a]', 'x = 1', '[a.bee]', 'w = 4', '[d]', 'v = 5'].join('\n'));
  });

  it("replaces a key's value only in its own section, leaving commented-out lines", () => {
    const toml = ['[a]', '# x = 0', 'x = 1', '[b]', 'x = 1'].join('\n');
    assert.equal(hostedConfig(toml, { drop: [], set: { 'a.x': '2' } }), ['[a]', '# x = 0', 'x = 2', '[b]', 'x = 1'].join('\n'));
  });

  it('refuses when the file no longer sets a key it should replace', () => {
    assert.throws(() => hostedConfig('[a]\ny = 1', { drop: [], set: { 'a.x': '2' } }), /no longer sets a\.x/);
  });

  it("gives the dev project the repo's sign-in settings without the parts only this PC can use", () => {
    const hosted = hostedConfig(readFileSync(join(root, 'supabase', 'config.toml'), 'utf8'), devChanges);
    for (const section of devChanges.drop) {
      assert.equal(hosted.includes(`[${section}]`), false, `[${section}] is still there`);
    }
    assert.doesNotMatch(hosted, /host\.docker\.internal|placeholder/);
    assert.match(hosted, /^site_url = "https:\/\/kraphtsmen\.com"$/m);
    assert.match(hosted, /^additional_redirect_urls = \[\]$/m);
    // What the dev project shares with the local stack stays: the admin claim, the six-digit email
    // codes and their templates, the authenticator codes, and the test numbers (local and dev only,
    // PLAN.md DX-18).
    for (const kept of ['[auth.hook.custom_access_token]', '[auth.email.template.confirmation]', '[auth.mfa.totp]', '[auth.sms.test_otp]']) {
      assert.ok(hosted.includes(kept), `${kept} is missing`);
    }
    assert.match(hosted, /^otp_length = 6$/m);
  });
});
