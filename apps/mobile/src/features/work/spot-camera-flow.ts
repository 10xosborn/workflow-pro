// The spot camera's logic on the phone (PLAN.md sections 9.3 and 14; P3 build sheet, step 6): what
// keeps it from taking a spot's photo, the photo it lines the view up with, the size a photo is kept
// at, and what it saves to send. The phone only predicts; begin_photo judges again when it arrives.
import { anchorArgs, type Anchor } from '@/features/outbox/anchor';
import type { QueuedCommand } from '@/features/outbox/outbox';

import { openCheckIn, type PhoneOverview } from './contract-overview';

/**
 * Why the camera can't photograph the spot now: no check-in yet today, today's check-in over
 * (design doc B4), photo consent off (SR-39), or the spot no longer live.
 */
export type CameraBlock = 'check-in-first' | 'check-in-ended' | 'consent-off' | 'spot-gone' | 'reference-waiting';

export function cameraBlock(overview: PhoneOverview, spotId: string): CameraBlock | undefined {
  if (!overview.consents.photos) return 'consent-off';
  if (!overview.spots.some((spot) => spot.spot_id === spotId)) return 'spot-gone';
  if (openCheckIn(overview) !== null) return undefined;
  const card = overview.check_in;
  return card !== null && card.ghana_date === overview.today ? 'check-in-ended' : 'check-in-first';
}

/** A photo the overlay can show: on the server by its storage path, or still on the phone as a file. */
export type Overlay =
  | { kind: 'last-photo' | 'approved'; photoId: string; path: string | null; file?: string }
  | { kind: 'none' };

const isPhotoFor = (spotId: string) => (command: QueuedCommand) => command.kind === 'photo' && command.args.p_spot_id === spotId && command.file !== undefined;

/**
 * What the view is lined up with (R3-45): the worker's own last photo of the spot since its
 * reference, the newest still on the phone first, or else the approved reference.
 */
export function overlayOf(overview: PhoneOverview, spotId: string, waiting: readonly QueuedCommand[]): Overlay {
  const spot = overview.spots.find((live) => live.spot_id === spotId);
  if (spot === undefined) return { kind: 'none' };
  const since = spot.reference?.valid_from ? Date.parse(spot.reference.valid_from) : Number.NEGATIVE_INFINITY;
  const local = waiting
    .filter(isPhotoFor(spotId))
    .filter((command) => command.createdAt >= since)
    .reduce<QueuedCommand | null>((newest, command) => (newest === null || command.createdAt > newest.createdAt ? command : newest), null);
  if (local !== null) return { kind: 'last-photo', photoId: local.id, path: null, file: local.file };
  if (spot.overlay) return { kind: 'last-photo', photoId: spot.overlay.photo_id, path: spot.overlay.path };
  if (spot.reference) return { kind: 'approved', photoId: spot.reference.photo_id, path: spot.reference.path };
  return { kind: 'none' };
}

/** The long edge a photo is kept at (section 9.3): small enough to send on a weak signal. */
export const photoLongEdge = 1600;

/** How to resize a shot so its long edge is at most 1600 px, or null when it's within that already. */
export function resizeFor(width: number, height: number): { width: number } | { height: number } | null {
  if (Math.max(width, height) <= photoLongEdge) return null;
  return width >= height ? { width: photoLongEdge } : { height: photoLongEdge };
}

/** The longest caption the server keeps (one line). */
export const captionMax = 200;

export type PhotoCapture = {
  id: string;
  checkInId: string;
  spotId: string;
  capturedAt: Date;
  uptimeMs: number;
  anchor: Anchor | null;
  /** The saved file: its size in bytes, the SHA-256 of those bytes in hex, and its pixels. */
  bytes: number;
  sha256: string;
  width: number;
  height: number;
  caption: string;
};

/** begin_photo's arguments for a photo; complete_photo sends the upload's own clock and uptime later. */
export function photoArgs(capture: PhotoCapture): Record<string, unknown> {
  const caption = capture.caption.replace(/\s+/g, ' ').trim().slice(0, captionMax);
  return {
    p_id: capture.id,
    p_check_in_id: capture.checkInId,
    p_spot_id: capture.spotId,
    p_device_at: capture.capturedAt.toISOString(),
    p_uptime_ms_capture: Math.round(capture.uptimeMs),
    ...anchorArgs(capture.anchor),
    p_bytes: capture.bytes,
    p_sha256: capture.sha256,
    p_width: capture.width,
    p_height: capture.height,
    p_caption: caption === '' ? null : caption,
  };
}

/** begin_reference_photo's arguments: the photo of a spot the site lead proposed, or a new one for a live spot. */
export function referenceArgs(capture: Omit<PhotoCapture, 'checkInId' | 'caption'>): Record<string, unknown> {
  return {
    p_id: capture.id,
    p_spot_id: capture.spotId,
    p_device_at: capture.capturedAt.toISOString(),
    p_uptime_ms_capture: Math.round(capture.uptimeMs),
    ...anchorArgs(capture.anchor),
    p_bytes: capture.bytes,
    p_sha256: capture.sha256,
    p_width: capture.width,
    p_height: capture.height,
  };
}

/** The spot to photograph next: the first live spot, in the client's order, not yet photographed today. */
export function nextSpot(overview: PhoneOverview, after: string): { spotId: string; name: string } | undefined {
  const next = overview.spots.find((spot) => spot.spot_id !== after && !spot.taken_today);
  return next ? { spotId: next.spot_id, name: next.name } : undefined;
}
