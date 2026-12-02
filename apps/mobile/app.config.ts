import type { ConfigContext, ExpoConfig } from 'expo/config';

// This file runs in Node at build time; the app's types only know React Native's require.
const nodeRequire = require as unknown as { (id: string): unknown; resolve(id: string): string };
const path = nodeRequire('node:path') as { relative(from: string, to: string): string; sep: string };
declare const __dirname: string;

// Each font by its path from this folder, with forward slashes. The app config feeds the
// fingerprint that names a build's runtime version, and an absolute path differs from machine to
// machine, so the owner's PC and Expo's servers worked out different runtime versions and the
// first preview build failed (2 Dec 2026). A relative path is the same everywhere.
const fromHere = (file: string) => path.relative(__dirname, nodeRequire.resolve(file)).split(path.sep).join('/');

const onestMedium = fromHere('@expo-google-fonts/onest/500Medium/Onest_500Medium.ttf');
const onestBold = fromHere('@expo-google-fonts/onest/700Bold/Onest_700Bold.ttf');
const barlowBold = fromHere('@expo-google-fonts/barlow/700Bold/Barlow_700Bold.ttf');

// DESIGN.md: Onest 500 and 700 and Barlow 700, embedded at build time. Styles name the family
// and weight (fontFamily 'Onest', fontWeight '700') on Android, iOS and web alike.
const fonts = {
  android: {
    fonts: [
      {
        fontFamily: 'Onest',
        fontDefinitions: [
          { path: onestMedium, weight: 500 },
          { path: onestBold, weight: 700 },
        ],
      },
      { fontFamily: 'Barlow', fontDefinitions: [{ path: barlowBold, weight: 700 }] },
    ],
  },
  ios: { fonts: [onestMedium, onestBold, barlowBold] },
};

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...(config as ExpoConfig),
  plugins: [...(config.plugins ?? []), ['expo-font', fonts]],
});
