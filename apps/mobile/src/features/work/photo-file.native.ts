// The spot camera's phone pieces (PLAN.md section 9.3; P3 build sheet, step 6): a shot resized and
// re-encoded, kept in the app's own folder until its upload is confirmed; the overlay photos kept
// on the phone for days without signal; and how much room the phone has left. photo-file.ts gives
// the web QA build's stand-ins.
import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import { getSupabase } from '@/lib/supabase';

import { resizeFor } from './spot-camera-flow';

export type SavedPhoto = { uri: string; bytes: number; sha256: string; width: number; height: number };

/** Below this much free space the camera stops taking photos, so those waiting to send are kept. */
const lowSpaceBytes = 50 * 1024 * 1024;

const folder = (name: string) => {
  const directory = new Directory(Paths.document, name);
  if (!directory.exists) directory.create({ intermediates: true });
  return directory;
};

const removeQuietly = (uri: string) => {
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // Already gone, or never written.
  }
};

/**
 * The shot as it's sent: at most 1600 px on its long edge, re-encoded as JPEG, which drops EXIF,
 * with its size and the SHA-256 of its bytes. The camera's own file goes once it's copied.
 */
export async function savePhoto(id: string, shot: { uri: string; width: number; height: number }): Promise<SavedPhoto> {
  const context = ImageManipulator.manipulate(shot.uri);
  const size = resizeFor(shot.width, shot.height);
  if (size) context.resize(size);
  const image = await context.renderAsync();
  const result = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.6 });
  const target = new File(folder('photos'), `${id}.jpg`);
  if (target.exists) target.delete();
  await new File(result.uri).move(target);
  removeQuietly(shot.uri);
  const kept = new File(folder('photos'), `${id}.jpg`);
  return { uri: kept.uri, bytes: kept.size, sha256: await kept.digest('SHA-256'), width: result.width, height: result.height };
}

/** A shot the worker retook, or a photo given up on. */
export async function discardPhoto(uri: string): Promise<void> {
  removeQuietly(uri);
}

export function storageLow(): boolean {
  try {
    return Paths.availableDiskSpace < lowSpaceBytes;
  } catch {
    return false;
  }
}

const overlayFile = (photoId: string) => new File(folder('overlays'), `${photoId}.jpg`);

/**
 * The overlay photo to show: the copy on the phone, or, with signal, a fresh copy fetched and kept;
 * null when there's neither. The site-photos bucket is private, so it's fetched by a signed link.
 */
export async function overlaySource(photo: { photoId: string; path: string }, online: boolean): Promise<string | null> {
  const kept = overlayFile(photo.photoId);
  if (kept.exists) return kept.uri;
  if (!online) return null;
  const { data, error } = await getSupabase().storage.from('site-photos').createSignedUrl(photo.path, 600);
  if (error || !data) return null;
  try {
    return (await File.downloadFileAsync(data.signedUrl, kept)).uri;
  } catch {
    removeQuietly(kept.uri);
    return data.signedUrl;
  }
}

/**
 * Keeps each live spot's overlay photo on the phone (section 14: the reference and the last photo
 * kept for offline use), fetching what's missing and letting go of the rest.
 */
export async function keepOverlays(photos: readonly { photoId: string; path: string }[]): Promise<void> {
  const wanted = new Set(photos.map((photo) => `${photo.photoId}.jpg`));
  for (const entry of folder('overlays').list()) {
    if (entry instanceof File && !wanted.has(entry.name)) removeQuietly(entry.uri);
  }
  for (const photo of photos) {
    if (!overlayFile(photo.photoId).exists) await overlaySource(photo, true);
  }
}
