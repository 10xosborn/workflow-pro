import * as Location from 'expo-location';
import { useCallback, useEffect, useState } from 'react';

import { fixWindowMs, freshReadings, type Reading, type Sampling } from './check-in-flow';

/**
 * The phone's location for a check-in (PLAN.md section 9.2): foreground only and precise, readings
 * for up to 30 seconds keeping the most accurate, then it stops, so location is read only at
 * check-in (SUPER_PROMPT 7.6). The site lead's pin capture looks for up to 60 seconds and keeps
 * every reading (section 5.10). `restart` looks again, for "Try again".
 */
export function useLocationSampling(enabled: boolean, windowMs: number = fixWindowMs): { sampling: Sampling; restart: () => void } {
  const [sampling, setSampling] = useState<Sampling>({ phase: 'asking' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    let live = true;
    let subscription: Location.LocationSubscription | null = null;
    let tick: ReturnType<typeof setInterval> | null = null;
    let best: Reading | null = null;
    let readings: Reading[] = [];
    // Every reading as it arrived: which are worth keeping is decided again from all of them each time.
    const arrived: Reading[] = [];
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
      setSampling({ phase: 'sampling', best: null, readings, elapsedMs: 0 });
      tick = setInterval(() => {
        const elapsedMs = Date.now() - started;
        if (elapsedMs < windowMs) {
          setSampling({ phase: 'sampling', best, readings, elapsedMs });
          return;
        }
        stop();
        setSampling({ phase: 'done', best, readings });
      }, 500);
      try {
        subscription = await Location.watchPositionAsync({ accuracy: Location.Accuracy.Highest, timeInterval: 1000, distanceInterval: 0 }, (location) => {
          const accuracy = location.coords.accuracy;
          if (accuracy === null || accuracy === undefined) return;
          arrived.push({ lat: location.coords.latitude, lng: location.coords.longitude, accuracy, mocked: location.mocked ?? null, at: location.timestamp });
          ({ readings, best } = freshReadings(arrived));
          setSampling({ phase: 'sampling', best, readings, elapsedMs: Date.now() - started });
        });
        if (!live) stop();
      } catch {
        stop();
        if (live) setSampling({ phase: 'done', best, readings });
      }
    })();

    return () => {
      live = false;
      stop();
    };
  }, [enabled, attempt, windowMs]);

  const restart = useCallback(() => setAttempt((count) => count + 1), []);
  return { sampling, restart };
}
