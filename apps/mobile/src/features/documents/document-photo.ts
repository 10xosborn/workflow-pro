// A document photo's size (slice 1.3, step 2): at most 1600 pixels on its long side, so a card's
// small print stays readable while the JPEG stays well under the documents bucket's 1 MB. The photo
// is re-encoded from its pixels, which drops the camera's metadata, its location tag included.

export const documentLongSide = 1600;

/** The size to resize a photo to, keeping its shape, or null when it's already no larger. */
export function documentResize(width: number, height: number): { width: number; height: number } | null {
  const long = Math.max(width, height);
  if (long <= documentLongSide) return null;
  const scale = documentLongSide / long;
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

export type PickedPhoto =
  | { status: 'picked'; uri: string }
  | { status: 'cancelled' }
  /** The phone said no to the camera; the worker can allow it in their settings. */
  | { status: 'denied' };

/** Where a photo can come from: the camera, the front camera for the selfie (never the photos, SR-27), or the photos. */
export type PhotoSource = 'camera' | 'selfie' | 'photos';
