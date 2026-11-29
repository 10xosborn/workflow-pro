import { useFonts } from 'expo-font';

export function useAppFonts(): [loaded: boolean, error: Error | null] {
  return useFonts([
    {
      fontFamily: 'Onest',
      fontDefinitions: [
        { path: require('@expo-google-fonts/onest/500Medium/Onest_500Medium.ttf'), weight: 500 },
        { path: require('@expo-google-fonts/onest/700Bold/Onest_700Bold.ttf'), weight: 700 },
      ],
    },
    {
      fontFamily: 'Barlow',
      fontDefinitions: [
        { path: require('@expo-google-fonts/barlow/700Bold/Barlow_700Bold.ttf'), weight: 700 },
      ],
    },
  ]);
}
