import { describe, expect, it } from '@jest/globals';

import { readPublicEnv } from '../public-env';

const localKey = 'sb_publishable_localTestKey_0123';

describe('the public settings', () => {
  it('reads the local Supabase URL and its publishable key', () => {
    expect(readPublicEnv({ supabaseUrl: 'http://127.0.0.1:54321', supabasePublishableKey: localKey })).toEqual({
      ok: true,
      env: { supabaseUrl: 'http://127.0.0.1:54321', supabasePublishableKey: localKey },
    });
  });

  it('names each missing variable', () => {
    expect(readPublicEnv({ supabaseUrl: undefined, supabasePublishableKey: '' })).toEqual({
      ok: false,
      problems: ['EXPO_PUBLIC_SUPABASE_URL is missing', 'EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY is missing'],
    });
  });

  it('refuses a secret key, and never repeats the value it refused', () => {
    // Built at run time, so no secret-shaped text sits in the repo for a scanner to flag.
    const secret = ['sb', 'secret', 'notARealKey_0123'].join('_');
    const result = readPublicEnv({ supabaseUrl: 'https://abcdefghijklmnop.supabase.co', supabasePublishableKey: secret });

    expect(result).toEqual({ ok: false, problems: ['EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY is malformed'] });
    expect(JSON.stringify(result)).not.toContain(secret);
  });

  it('refuses an address that is not http or https', () => {
    expect(readPublicEnv({ supabaseUrl: '127.0.0.1:54321', supabasePublishableKey: localKey })).toEqual({
      ok: false,
      problems: ['EXPO_PUBLIC_SUPABASE_URL is malformed'],
    });
    expect(readPublicEnv({ supabaseUrl: 'ftp://127.0.0.1', supabasePublishableKey: localKey }).ok).toBe(false);
  });
});
