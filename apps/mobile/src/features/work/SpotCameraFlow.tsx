import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Crypto from 'expo-crypto';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, StyleSheet } from 'react-native';

import type { Anchor } from '@/features/outbox/anchor';
import { useOutbox } from '@/features/outbox/OutboxProvider';
import { goBack } from '@/lib/back';
import { useOnline } from '@/lib/use-online';

import { onPhone, openCheckIn } from './contract-overview';
import { discardPhoto, overlaySource, savePhoto, storageLow, type SavedPhoto } from './photo-file';
import { useContractOverview } from './queries';
import type { SpotCamera } from './spot-camera';
import { cameraBlock, captionMax, nextSpot, overlayOf, photoArgs } from './spot-camera-flow';
import { SpotCameraScreen } from './SpotCameraScreen';

/** A shot kept on the phone but not yet saved to send: retaking or leaving lets it go. */
type Shot = { id: string; checkInId: string; capturedAt: Date; uptimeMs: number; anchor: Anchor | null; photo: SavedPhoto };

/**
 * The spot camera (PLAN.md sections 9.3 and 14; DS-7): the live view lined up with the spot's
 * overlay, a shot resized and hashed on the phone, then saved in the outbox with its capture time,
 * which sends it now or when there's signal. "Use photo" moves on to the next spot still to
 * photograph today, or back to the contract once there's none.
 */
export function SpotCameraFlow({ contractId, spotId }: { contractId: string; spotId: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const online = useOnline();
  const outbox = useOutbox();
  const overview = useContractOverview(contractId);
  const [permission, requestPermission] = useCameraPermissions();
  const camera = useRef<CameraView>(null);
  const [ready, setReady] = useState(false);
  const [shot, setShot] = useState<Shot | null>(null);
  const [busy, setBusy] = useState(false);
  const [caption, setCaption] = useState('');
  const [notice, setNotice] = useState<string>();
  const [low, setLow] = useState(storageLow);
  const [overlayUri, setOverlayUri] = useState<string | null>(null);

  // A phone that hasn't asked yet asks now; once refused, the screen points to the settings.
  const unasked = permission !== null && (permission.status as string) === 'undetermined';
  useEffect(() => {
    if (unasked) void requestPermission();
  }, [unasked, requestPermission]);

  // A shot not saved to send goes when the screen does.
  const unsaved = useRef<string | null>(null);
  useEffect(() => () => void (unsaved.current && discardPhoto(unsaved.current)), []);

  const seen = overview.data ? onPhone(overview.data, outbox.waiting, Date.now()) : undefined;
  const spot = seen?.spots.find((live) => live.spot_id === spotId);
  const block = seen ? cameraBlock(seen, spotId) : undefined;
  const overlay = seen ? overlayOf(seen, spotId, outbox.waiting) : ({ kind: 'none' } as const);
  const overlayKey = overlay.kind === 'none' ? 'none' : `${overlay.photoId}|${overlay.file ?? ''}|${overlay.path ?? ''}`;

  useEffect(() => {
    let live = true;
    if (overlay.kind === 'none') setOverlayUri(null);
    else if (overlay.file) setOverlayUri(overlay.file);
    else if (overlay.path !== null) {
      void overlaySource({ photoId: overlay.photoId, path: overlay.path }, online)
        .catch(() => null)
        .then((uri) => live && setOverlayUri(uri));
    }
    return () => {
      live = false;
    };
    // The key names the overlay; the object itself is new on each render.
  }, [overlayKey, online]);

  const onBack = () => goBack(router);
  const done = seen ? seen.spots.filter((live) => live.taken_today).length : 0;
  const base: Omit<SpotCamera, 'phase'> = {
    projectName: seen?.contract.project_name ?? '',
    spotName: spot?.name ?? '',
    done,
    total: seen?.spots.length ?? 0,
    reference: overlay.kind === 'none' || overlayUri === null ? 'none' : overlay.kind,
    storageLow: low,
    busy,
    caption,
  };

  const take = async () => {
    const open = seen ? openCheckIn(seen) : null;
    if (camera.current === null || open === null || busy) return;
    setBusy(true);
    setNotice(undefined);
    try {
      // The capture's time is the shutter's.
      const capturedAt = outbox.phoneClock.deviceNow();
      const uptimeMs = await outbox.phoneClock.uptimeMs();
      const picture = await camera.current.takePictureAsync({ quality: 0.9, exif: false });
      const id = Crypto.randomUUID();
      const photo = await savePhoto(id, picture);
      unsaved.current = photo.uri;
      setShot({ id, checkInId: open.id, capturedAt, uptimeMs, anchor: outbox.anchor, photo });
    } catch {
      setNotice(t('camera.shotFailed'));
    } finally {
      setBusy(false);
    }
  };

  const use = async () => {
    if (shot === null || seen === undefined || busy) return;
    setBusy(true);
    setNotice(undefined);
    try {
      await outbox.save({
        id: shot.id,
        kind: 'photo',
        createdAt: shot.capturedAt.getTime(),
        args: photoArgs({ ...shot, spotId, ...shot.photo, caption }),
        // It waits for its check-in while that is still on the phone.
        needs: shot.checkInId,
        file: shot.photo.uri,
      });
      unsaved.current = null;
      setLow(storageLow());
      const next = nextSpot(seen, spotId);
      if (next) router.replace({ pathname: '/work/[id]/camera/[spotId]', params: { id: contractId, spotId: next.spotId } });
      else onBack();
    } catch {
      setNotice(t('camera.saveFailed'));
      setBusy(false);
    }
  };

  const retake = () => {
    if (shot !== null) void discardPhoto(shot.photo.uri);
    unsaved.current = null;
    setShot(null);
    setCaption('');
    setNotice(undefined);
  };

  let view: SpotCamera;
  if (seen === undefined) view = { ...base, phase: overview.isError ? 'error' : 'starting' };
  else if (shot !== null) view = { ...base, phase: 'captured' };
  else if (block !== undefined) view = { ...base, phase: 'blocked', blocked: block };
  else if (permission !== null && !permission.granted && !unasked) view = { ...base, phase: 'camera-off' };
  else view = { ...base, phase: ready && permission?.granted ? 'framing' : 'starting' };

  const showCamera = permission?.granted === true && seen !== undefined && block === undefined && shot === null;
  return (
    <SpotCameraScreen
      view={view}
      viewfinder={
        showCamera ? (
          <CameraView ref={camera} style={StyleSheet.absoluteFill} facing="back" mode="picture" animateShutter onCameraReady={() => setReady(true)} />
        ) : null
      }
      reference={overlayUri ? <Image source={{ uri: overlayUri }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
      still={shot ? <Image source={{ uri: shot.photo.uri }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
      notice={notice}
      onBack={onBack}
      onTakePhoto={() => void take()}
      onRetake={retake}
      onUsePhoto={() => void use()}
      onChangeCaption={(text) => setCaption(text.slice(0, captionMax))}
      onOpenSettings={() => void Linking.openSettings().catch(() => {})}
      onCheckIn={() => router.replace({ pathname: '/work/[id]/check-in', params: { id: contractId } })}
      onOpenConsent={() => router.push('/settings/consents')}
      onRetry={() => void overview.refetch()}
    />
  );
}
