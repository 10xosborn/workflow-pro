import type { CheckIn, CheckInView } from '@/features/work/check-in';

// Demo data for check-in. The pin's coordinates are a public spot in Kasoa town, not anyone's
// plot; the ring and the readings are invented.
const confirmed: CheckIn['pin'] = { kind: 'confirmed', ringMetres: 50, latitude: 5.534, longitude: -0.417 };
const base = { projectName: 'House at Kasoa', pin: confirmed };

export const checkInStates = {
  improving: { status: 'ready', checkIn: { ...base, outcome: { kind: 'improving', fix: { metres: 40, bearing: 70, accuracy: 24 } } } },
  'checked-in': {
    status: 'ready',
    checkIn: { ...base, outcome: { kind: 'checked-in', at: '2026-10-30T07:12:00Z', fix: { metres: 18, bearing: 40, accuracy: 6 } } },
  },
  'no-location': { status: 'ready', checkIn: { ...base, outcome: { kind: 'no-location' } } },
  'poor-accuracy': { status: 'ready', checkIn: { ...base, outcome: { kind: 'poor-accuracy', fix: { metres: 25, bearing: 200, accuracy: 60 } } } },
  outside: { status: 'ready', checkIn: { ...base, outcome: { kind: 'outside', fix: { metres: 140, bearing: 120, accuracy: 9 } } } },
  'test-location': { status: 'ready', checkIn: { ...base, outcome: { kind: 'test-location' } } },
  'proposed-pin': {
    status: 'ready',
    checkIn: { ...base, pin: { kind: 'proposed', ringMetres: 50, label: '', latitude: 5.534, longitude: -0.417 }, outcome: { kind: 'ready', fix: { metres: 31, bearing: 300, accuracy: 8 } } },
  },
  'no-pin': { status: 'ready', checkIn: { ...base, pin: { kind: 'none' }, outcome: { kind: 'ready', fix: { metres: 0, bearing: 0, accuracy: 8 } } } },
  'pin-by-hand': {
    status: 'ready',
    checkIn: { ...base, pin: { kind: 'by-hand', ringMetres: 80, latitude: 5.534, longitude: -0.417 }, outcome: { kind: 'ready', fix: { metres: 18, bearing: 150, accuracy: 7 } } },
  },
  'clock-out': {
    status: 'ready',
    checkIn: { ...base, clockMinutesOut: 4, outcome: { kind: 'checked-in', at: '2026-10-30T07:12:00Z', fix: { metres: 18, bearing: 40, accuracy: 6 } } },
  },
  'clock-held': {
    status: 'ready',
    checkIn: { ...base, clockMinutesOut: 25, outcome: { kind: 'ready', fix: { metres: 18, bearing: 40, accuracy: 6 } } },
  },
  'not-started': { status: 'ready', checkIn: { ...base, outcome: { kind: 'not-started', on: '2026-11-23' } } },
  'already-in': { status: 'ready', checkIn: { ...base, outcome: { kind: 'already-in', at: '2026-10-30T07:12:00Z' } } },
  'consent-off': { status: 'ready', checkIn: { ...base, outcome: { kind: 'consent-off' } } },
  'permission-off': { status: 'ready', checkIn: { ...base, outcome: { kind: 'permission-off' } } },
  approximate: { status: 'ready', checkIn: { ...base, outcome: { kind: 'approximate' } } },
  offline: {
    status: 'ready',
    checkIn: { ...base, outcome: { kind: 'checked-in', at: '2026-10-30T07:12:00Z', fix: { metres: 18, bearing: 40, accuracy: 6 }, queued: true } },
  },
  loading: { status: 'loading', projectName: base.projectName },
  error: { status: 'error', projectName: base.projectName },
} satisfies Record<string, CheckInView>;

export type CheckInState = keyof typeof checkInStates;

export const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${confirmed.latitude},${confirmed.longitude}`;
