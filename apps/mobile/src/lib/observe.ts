import { useObserve, type ObserveConfig } from 'expo-observe';
import { useEffect } from 'react';

/**
 * Expo Observe (the owner's answer of 2 Dec 2026): how fast the app starts and each screen opens on
 * the testers' phones, and the app's error reports, in the Observe tab on expo.dev. It stands in
 * for the plan's Sentry for now. Route parameters that hold personal data or name a record stay on
 * the phone (CLAUDE.md: no personal data in logs): a screen's route pattern still goes, its values
 * don't. Network traces stay off, as they are by default.
 */
export const observeConfig: ObserveConfig = {
  integrations: { 'expo-router': { filteredParams: ['phone', 'email', 'id', 'spotId'] } },
};

/**
 * Marks the screen ready to use, for Observe's time to interactive, once its content shows. The
 * first mark in a session is the app's; each entry screen marks its own, so a launch that opens on
 * any of them is measured.
 */
export function useMarkInteractive(ready: boolean) {
  const { markInteractive } = useObserve();
  useEffect(() => {
    if (ready) markInteractive();
  }, [ready, markInteractive]);
}
