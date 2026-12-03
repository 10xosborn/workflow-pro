// A company's logo (combined slice 1; PLAN.md section 4.1's logos bucket): the picked picture keeps
// its shape and is at most 400 pixels on its long side, saved as PNG so a logo's clear background
// stays clear. Even a picture PNG can't squeeze stays under the bucket's 1 MB at that size
// (400 x 400 x 4 bytes is 640 KB). Re-encoding from the pixels drops the photo's metadata.

export const logoLongSide = 400;

/** The size to resize a logo to, keeping its shape, or null when it's already no larger. */
export function logoResize(width: number, height: number): { width: number; height: number } | null {
  const long = Math.max(width, height);
  if (long <= logoLongSide) return null;
  const scale = logoLongSide / long;
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

export type PickedLogo = { status: 'picked'; uri: string } | { status: 'cancelled' };

/** Where a logo lives in the logos bucket: the company's folder, under a new name each time. */
export const logoPath = (orgId: string, fileId: string) => `${orgId}/${fileId}.png`;
