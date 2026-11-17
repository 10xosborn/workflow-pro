// Fixtures mode (PLAN.md, section 2): `npm run web:fixtures` sets EXPO_PUBLIC_APP_ENV=fixtures, and a
// dev build then opens on the state pages with demo data. A release build never does: fixtures
// never ship.
export function isFixturesMode(dev: boolean, appEnv: string | undefined): boolean {
  return dev && appEnv === 'fixtures';
}

export const fixturesMode = isFixturesMode(__DEV__, process.env.EXPO_PUBLIC_APP_ENV);
