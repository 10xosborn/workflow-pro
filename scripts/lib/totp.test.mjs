import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { base32Decode, secondsLeft, totp } from './totp.mjs';

describe('one-time codes', () => {
  // RFC 6238, appendix B: the SHA-1 seed "12345678901234567890", 8 digits.
  const seed = Buffer.from('12345678901234567890');
  for (const [seconds, code] of [
    [59, '94287082'],
    [1111111109, '07081804'],
    [1111111111, '14050471'],
    [1234567890, '89005924'],
    [2000000000, '69279037'],
    [20000000000, '65353130'],
  ]) {
    it(`gives the RFC 6238 code at ${seconds} s`, () => {
      assert.equal(totp('', seconds * 1000, { digits: 8, key: seed }), code);
    });
  }

  it('reads a base32 secret, as authenticator apps show it', () => {
    // "12345678901234567890" in base32.
    assert.deepEqual(base32Decode('GEZDGNBV GY3TQOJQ GEZDGNBV GY3TQOJQ'), seed);
    assert.throws(() => base32Decode('not base32!'), /totp_secret_invalid/);
  });

  it('gives six digits by default, as Auth checks them', () => {
    assert.match(totp('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', 59_000), /^\d{6}$/);
    assert.equal(totp('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', 59_000), '287082');
  });

  it('says how long the code lasts', () => {
    assert.equal(secondsLeft(59_000), 1);
    assert.equal(secondsLeft(60_000), 30);
  });
});
