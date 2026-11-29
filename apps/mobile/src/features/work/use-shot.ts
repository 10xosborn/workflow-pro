import { useCameraPermissions, type CameraView } from 'expo-camera';
import * as Crypto from 'expo-crypto';
import { useEffect, useRef, useState } from 'react';

import type { Anchor } from '@/features/outbox/anchor';
import type { PhoneClock } from '@/features/outbox/transport';

import { discardPhoto, savePhoto, type SavedPhoto } from './photo-file';

/** The camera permission: asked once when the phone hasn't asked yet; `off` once it's refused. */
export function useCameraAccess() {
  const [permission, request] = useCameraPermissions();
  const unasked = permission !== null && (permission.status as string) === 'undetermined';
  useEffect(() => {
    if (unasked) void request();
  }, [unasked, request]);
  return { granted: permission?.granted === true, off: permission !== null && !permission.granted && !unasked };
}

/** A shot kept on the phone but not yet saved to send: retaking or leaving lets it go. */
export type Shot = { id: string; capturedAt: Date; uptimeMs: number; anchor: Anchor | null; photo: SavedPhoto };

/**
 * The camera's shot, shared by the spot camera and the site lead's reference camera (section 9.3):
 * the capture time is the shutter's, the shot is kept at 1600 px with its SHA-256 (photo-file), and
 * a shot nobody kept is deleted when the screen goes.
 */
export function useShot(clock: PhoneClock, anchor: Anchor | null) {
  const camera = useRef<CameraView>(null);
  const [ready, setReady] = useState(false);
  const [shot, setShot] = useState<Shot | null>(null);
  const [busy, setBusy] = useState(false);
  const unsaved = useRef<string | null>(null);
  useEffect(() => () => void (unsaved.current && discardPhoto(unsaved.current)), []);

  /** Takes and keeps the shot; false when the camera or the phone couldn't. */
  const take = async (): Promise<boolean> => {
    if (camera.current === null || busy) return false;
    setBusy(true);
    try {
      const capturedAt = clock.deviceNow();
      const uptimeMs = await clock.uptimeMs();
      const picture = await camera.current.takePictureAsync({ quality: 0.9, exif: false });
      const id = Crypto.randomUUID();
      const photo = await savePhoto(id, picture);
      unsaved.current = photo.uri;
      setShot({ id, capturedAt, uptimeMs, anchor, photo });
      return true;
    } catch {
      return false;
    } finally {
      setBusy(false);
    }
  };

  const retake = () => {
    if (shot !== null) void discardPhoto(shot.photo.uri);
    unsaved.current = null;
    setShot(null);
  };

  /** The shot is saved to send, or sent: it's no longer this screen's to delete. */
  const kept = () => {
    unsaved.current = null;
  };

  return { camera, ready, onCameraReady: () => setReady(true), shot, busy, setBusy, take, retake, kept };
}
