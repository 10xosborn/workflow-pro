import { describe, expect, it } from '@jest/globals';
import type { ConfigContext, ExpoConfig } from 'expo/config';

import appConfig from '../../../app.config';

type FontPlugin = [string, { android: { fonts: { fontDefinitions: { path: string }[] }[] }; ios: { fonts: string[] } }];

// Value: protects=a build's runtime version is worked out the same on any machine, so a preview
// build made on the owner's PC or on Expo's servers matches the updates the preview workflow
// publishes; fails_when=a plugin's settings carry an absolute path again; why_new=the first preview
// build (2 Dec 2026) failed on exactly this, its PC and EAS fingerprints differing by the font
// paths; seam=none; no_claim=the rest of the fingerprint (native folders, package versions)
describe('app.config.ts', () => {
  it('names the embedded fonts by paths that are the same on every machine', () => {
    const config = appConfig({ config: { name: 'Kraphtsmen', slug: 'kraphtsmen', plugins: [] } } as unknown as ConfigContext) as ExpoConfig;
    const font = config.plugins?.find((plugin) => Array.isArray(plugin) && plugin[0] === 'expo-font') as FontPlugin | undefined;
    expect(font).toBeDefined();
    const paths = [...font![1].android.fonts.flatMap((family) => family.fontDefinitions.map((definition) => definition.path)), ...font![1].ios.fonts];
    expect(paths).toHaveLength(6);
    for (const path of paths) {
      expect(path).toMatch(/^\.\.?\//);
      expect(path).not.toMatch(/\\|^[A-Za-z]:|^\//);
    }
  });
});
