import { describe, expect, it } from '@jest/globals';

import { isFixturesMode } from '../app-env';

describe('fixtures mode', () => {
  it('is on in a dev build started with EXPO_PUBLIC_APP_ENV=fixtures', () => {
    expect(isFixturesMode(true, 'fixtures')).toBe(true);
  });

  it('is never on in a release build, whatever the environment says', () => {
    expect(isFixturesMode(false, 'fixtures')).toBe(false);
  });

  it('is off in a dev build started any other way', () => {
    expect(isFixturesMode(true, undefined)).toBe(false);
    expect(isFixturesMode(true, 'local')).toBe(false);
  });
});
