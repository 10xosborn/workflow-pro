import * as Location from 'expo-location';
import { useCallback, useEffect, useState } from 'react';

import { fixWindowMs, type Reading } from './check-in-flow';

export type Sampling =
  /** Asking the phone for its location permission. */
  | { phase: 'asking' }
  | { phase: 'denied' }
  /** Allowed, but only an approximate location (Android 12+, iOS 14+). */
  | { phase: 'approximate' }
  | { phase: 'sampling'; best: Reading | null; elapsedMs: number }
  /** The 30 seconds are up; `best` is the most accurate reading, if any came. */
  | { phase: 'done'; best: Reading | null };

/**
 * The phone's location for a check-in (PLAN.md section 9.2): foreground only and precise, readings
 * for up to 30 seconds keeping the most accurate, then it stops, so location is read only at
 * check-in (SUPER_PROMPT 7.6). `restart` looks again, for "Try again".
 */
export function useLocationSampling(enabled: boolean): { sampling: Sampling; restart: () => void } {
  const [sampling, setSampling] = useState<Sampling>({ phase: 'asking' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    let live = true;
    let subscription: Location.LocationSubscription | null = null;
    let tick: ReturnType<typeof setInterval> | null = null;
    let best: Reading | null = null;
    const stop = () => {
      subscription?.remove();
      subscription = null;
      if (tick) clearInterval(tick);
      tick = null;
    };

    void (async () => {
      setSampling({ phase: 'asking' });
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!live) return;
      if (!permission.granted || permission.android?.accuracy === 'none') {
        setSampling({ phase: 'denied' });
        return;
      }
      if (permission.ios?.accuracy === 'reduced' || permission.android?.accuracy === 'coarse') {
        setSampling({ phase: 'approximate' });
        return;
      }
      const started = Date.now();
      setSampling({ phase: 'sampling', best: null, elapsedMs: 0 });
      tick = setInterval(() => {
        const elapsedMs = Date.now() - started;
        if (elapsedMs < fixWindowMs) {
          setSampling({ phase: 'sampling', best, elapsedMs });
          return;
        }
        stop();
        setSampling({ phase: 'done', best });
      }, 500);
      try {
        subscription = await Location.watchPositionAsync({ accuracy: Location.Accuracy.Highest, timeInterval: 1000, distanceInterval: 0 }, (location) => {
          const accuracy = location.coords.accuracy;
          if (accuracy === null || accuracy === undefined || (best !== null && accuracy >= best.accuracy)) return;
          best = { lat: location.coords.latitude, lng: location.coords.longitude, accuracy, mocked: location.mocked ?? null, at: location.timestamp };
          setSampling({ phase: 'sampling', best, elapsedMs: Date.now() - started });
        });
        if (!live) stop();
      } catch {
        stop();
        if (live) setSampling({ phase: 'done', best });
      }
    })();

    return () => {
      live = false;
      stop();
    };
  }, [enabled, attempt]);

  const restart = useCallback(() => setAttempt((count) => count + 1), []);
  return { sampling, restart };
}
