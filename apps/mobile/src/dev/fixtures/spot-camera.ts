import type { SpotCamera } from '@/features/work/spot-camera';

// Demo data for the spot camera: Kofi's third spot of the day on the invented project.
const columns: SpotCamera = { projectName: 'House at Kasoa', spotName: 'Columns', done: 2, total: 4, phase: 'framing', reference: 'approved' };

export const spotCameraStates = {
  starting: { ...columns, phase: 'starting' },
  framing: columns,
  captured: { ...columns, phase: 'captured' },
  'last-photo': { ...columns, reference: 'last-photo' },
  'no-reference': { ...columns, reference: 'none' },
  'camera-off': { ...columns, phase: 'camera-off' },
  'storage-low': { ...columns, storageLow: true },
  'captured-caption': { ...columns, phase: 'captured', caption: 'Second course of blocks laid' },
  saving: { ...columns, phase: 'captured', caption: 'Second course of blocks laid', busy: true },
  'check-in-first': { ...columns, phase: 'blocked', blocked: 'check-in-first' },
  'check-in-ended': { ...columns, phase: 'blocked', blocked: 'check-in-ended' },
  'consent-off': { ...columns, phase: 'blocked', blocked: 'consent-off' },
  'spot-gone': { ...columns, phase: 'blocked', blocked: 'spot-gone' },
  error: { ...columns, phase: 'error' },
  reference: { ...columns, reference: 'none' },
  'reference-captured': { ...columns, phase: 'captured' },
  'reference-waiting': { ...columns, phase: 'blocked', blocked: 'reference-waiting' },
} satisfies Record<string, SpotCamera>;

export type SpotCameraState = keyof typeof spotCameraStates;

/** The stand-in pictures: today's view, the reference it's lined up with, and the shot. */
export const spotCameraPhotos = {
  view: { spot: 'columns', courses: 6 },
  reference: { spot: 'columns', courses: 5 },
} as const;
