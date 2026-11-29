import { formatGhanaDay, formatGhanaTime } from '@workflow-pro/shared';
import type { TFunction } from 'i18next';

/**
 * What a photo's proof strip says (PLAN.md section 14; DS-9): when it was taken and by whom, the
 * check-in its place comes from, and the pin as it stood: confirmed, proposed, placed by hand, moved
 * since, or none yet. The demo's stand-ins carry no pin, and read as confirmed.
 */
export type PhotoFacts = {
  takenAt: string;
  by: string;
  checkInAt: string;
  metres?: number;
  accuracy?: number;
  pin?: 'confirmed' | 'proposed' | 'by-hand' | 'none';
  /** The Ghana date ("2026-10-29") the pin moved after the check-in: the distance is to the old pin. */
  pinMovedOn?: string;
};

const day = (iso: string) => formatGhanaDay(new Date(iso));
const time = (iso: string) => formatGhanaTime(new Date(iso));

export function proofStrip(t: TFunction, photo: PhotoFacts): string {
  const base = { day: day(photo.takenAt), time: time(photo.takenAt), name: photo.by, checkIn: time(photo.checkInAt) };
  const measured = photo.metres !== undefined && photo.accuracy !== undefined ? { metres: photo.metres, accuracy: photo.accuracy } : undefined;
  if (photo.pin === 'none' || measured === undefined) return t('project.photos.stripNoPin', base);
  if (photo.pinMovedOn) return t('project.photos.stripMoved', { ...base, ...measured, moved: day(`${photo.pinMovedOn}T12:00:00Z`) });
  if (photo.pin === 'proposed') return t('project.photos.stripProposed', { ...base, ...measured });
  if (photo.pin === 'by-hand') return t('project.photos.stripByHand', { ...base, ...measured });
  return t('project.photos.strip', { ...base, ...measured });
}
