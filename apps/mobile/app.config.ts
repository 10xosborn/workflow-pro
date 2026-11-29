import type { ConfigContext, ExpoConfig } from 'expo/config';

// This file runs in Node at build time; the app's types only know React Native's require.
const nodeRequire = require as unknown as { resolve(id: string): string };

const onestMedium = nodeRequire.resolve('@expo-google-fonts/onest/500Medium/Onest_500Medium.ttf');
const onestBold = nodeRequire.resolve('@expo-google-fonts/onest/700Bold/Onest_700Bold.ttf');
const barlowBold = nodeRequire.resolve('@expo-google-fonts/barlow/700Bold/Barlow_700Bold.ttf');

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
