// The web QA build's stand-ins for the spot camera's phone pieces (PLAN.md section 14; SR-54):
// the shot re-encoded by the browser, kept as a blob link for the page's life, hashed with Web
// Crypto, and the overlay fetched by a signed link with nothing kept. photo-file.native.ts is the
// phone's.
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import { getSupabase } from '@/lib/supabase';

import { resizeFor } from './spot-camera-flow';

export type SavedPhoto = { uri: string; bytes: number; sha256: string; width: number; height: number };

const hex = (buffer: ArrayBuffer) => Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, '0')).join('');

export async function savePhoto(_id: string, shot: { uri: string; width: number; height: number }): Promise<SavedPhoto> {
  const context = ImageManipulator.manipulate(shot.uri);
  const size = resizeFor(shot.width, shot.height);
  if (size) context.resize(size);
  const image = await context.renderAsync();
  const result = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.6 });
  const body = await (await fetch(result.uri)).arrayBuffer();
  const uri = URL.createObjectURL(new Blob([body], { type: 'image/jpeg' }));
  return { uri, bytes: body.byteLength, sha256: hex(await crypto.subtle.digest('SHA-256', body)), width: result.width, height: result.height };
}

export async function discardPhoto(uri: string): Promise<void> {
  if (uri.startsWith('blob:')) URL.revokeObjectURL(uri);
}

export function storageLow(): boolean {
  return false;
}

export async function overlaySource(photo: { photoId: string; path: string }, online: boolean): Promise<string | null> {
  if (!online) return null;
  const { data, error } = await getSupabase().storage.from('site-photos').createSignedUrl(photo.path, 600);
  return error || !data ? null : data.signedUrl;
}

export async function keepOverlays(_photos: readonly { photoId: string; path: string }[]): Promise<void> {
  // The browser keeps nothing for offline use.
}
