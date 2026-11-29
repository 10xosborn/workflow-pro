import { CameraView } from 'expo-camera';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, StyleSheet } from 'react-native';

import { useOutbox } from '@/features/outbox/OutboxProvider';
import { goBack } from '@/lib/back';
import { useOnline } from '@/lib/use-online';

import { onPhone, openCheckIn } from './contract-overview';
import { overlaySource, storageLow } from './photo-file';
import { useContractOverview } from './queries';
import type { SpotCamera } from './spot-camera';
import { cameraBlock, captionMax, nextSpot, overlayOf, photoArgs } from './spot-camera-flow';
import { SpotCameraScreen } from './SpotCameraScreen';
import { useCameraAccess, useShot } from './use-shot';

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
  const access = useCameraAccess();
  const camera = useShot(outbox.phoneClock, outbox.anchor);
  // The check-in the shot was taken during, kept with it.
  const [checkInId, setCheckInId] = useState<string | null>(null);
  const [caption, setCaption] = useState('');
  const [notice, setNotice] = useState<string>();
  const [low, setLow] = useState(storageLow);
  const [overlayUri, setOverlayUri] = useState<string | null>(null);

  const seen = overview.data ? onPhone(overview.data, outbox.waiting, Date.now(), { anchor: outbox.anchor, readAt: overview.dataUpdatedAt }) : undefined;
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
    busy: camera.busy,
    caption,
  };

  const take = async () => {
    const open = seen ? openCheckIn(seen) : null;
    if (open === null) return;
    setNotice(undefined);
    if (await camera.take()) setCheckInId(open.id);
    else setNotice(t('camera.shotFailed'));
  };

  const use = async () => {
    const shot = camera.shot;
    if (shot === null || checkInId === null || seen === undefined || camera.busy) return;
    camera.setBusy(true);
    setNotice(undefined);
    try {
      await outbox.save({
        id: shot.id,
        kind: 'photo',
        contractId,
        createdAt: shot.capturedAt.getTime(),
        args: photoArgs({ ...shot, checkInId, spotId, ...shot.photo, caption }),
        // It waits for its check-in while that is still on the phone.
        needs: checkInId,
        file: shot.photo.uri,
      });
      camera.kept();
      setLow(storageLow());
      const next = nextSpot(seen, spotId);
      if (next) router.replace({ pathname: '/work/[id]/camera/[spotId]', params: { id: contractId, spotId: next.spotId } });
      else onBack();
    } catch {
      setNotice(t('camera.saveFailed'));
      camera.setBusy(false);
    }
  };

  let view: SpotCamera;
  if (seen === undefined) view = { ...base, phase: overview.isError ? 'error' : 'starting' };
  else if (camera.shot !== null) view = { ...base, phase: 'captured' };
  else if (block !== undefined) view = { ...base, phase: 'blocked', blocked: block };
  else if (access.off) view = { ...base, phase: 'camera-off' };
  else view = { ...base, phase: camera.ready && access.granted ? 'framing' : 'starting' };

  const showCamera = access.granted && seen !== undefined && block === undefined && camera.shot === null;
  return (
    <SpotCameraScreen
      view={view}
      viewfinder={
        showCamera ? (
          <CameraView ref={camera.camera} style={StyleSheet.absoluteFill} facing="back" mode="picture" animateShutter onCameraReady={camera.onCameraReady} />
        ) : null
      }
      reference={overlayUri ? <Image source={{ uri: overlayUri }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
      still={camera.shot ? <Image source={{ uri: camera.shot.photo.uri }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
      notice={notice}
      onBack={onBack}
      onTakePhoto={() => void take()}
      onRetake={() => {
        camera.retake();
        setCaption('');
        setNotice(undefined);
      }}
      onUsePhoto={() => void use()}
      onChangeCaption={(text) => setCaption(text.slice(0, captionMax))}
      onOpenSettings={() => void Linking.openSettings().catch(() => {})}
      onCheckIn={() => router.replace({ pathname: '/work/[id]/check-in', params: { id: contractId } })}
      onOpenConsent={() => router.push('/settings/consents')}
      onRetry={() => void overview.refetch()}
    />
  );
}
