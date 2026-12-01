// The portrait's shape (DESIGN.md, Layout: people are 3:4 portraits, like an ID card) and size: the
// picked photo is cut to 3:4 about its centre and kept at most 600 by 800, as JPEG, which drops EXIF
// and keeps it well under the portraits bucket's 1 MB.

export const portraitWidth = 600;
export const portraitHeight = 800;

/** The largest 3:4 rectangle at the photo's centre, in whole pixels. */
export function portraitCrop(width: number, height: number): { originX: number; originY: number; width: number; height: number } {
  if (width * 4 > height * 3) {
    const cropWidth = Math.floor((height * 3) / 4);
    return { originX: Math.floor((width - cropWidth) / 2), originY: 0, width: cropWidth, height };
  }
  const cropHeight = Math.floor((width * 4) / 3);
  return { originX: 0, originY: Math.floor((height - cropHeight) / 2), width, height: cropHeight };
}

/** The size to resize the cut photo to, or null when it's already no larger. */
export function portraitResize(width: number, height: number): { width: number; height: number } | null {
  return width > portraitWidth || height > portraitHeight ? { width: portraitWidth, height: portraitHeight } : null;
}

export type PickedPortrait =
  | { status: 'picked'; uri: string }
  | { status: 'cancelled' }
  /** The phone said no to the camera; the worker can allow it in their settings, or choose a photo. */
  | { status: 'denied' };

/** Where the portrait lives in the portraits bucket: the worker's own folder, under a new name each time. */
export const portraitPath = (userId: string, fileId: string) => `${userId}/${fileId}.jpg`;
