import { useQueryClient } from '@tanstack/react-query';
import { CameraView } from 'expo-camera';
import * as Crypto from 'expo-crypto';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, StyleSheet } from 'react-native';

import { failureKey } from '@/features/account/failures';
import { photoFileMissing } from '@/features/outbox/outbox';
import { useOutbox } from '@/features/outbox/OutboxProvider';
import { goBack } from '@/lib/back';
import { useOnline } from '@/lib/use-online';

import { command } from './commands';
import { onPhone, openCheckIn } from './contract-overview';
import { ProposeSpotScreen } from './ProposeSpotScreen';
import { contractOverviewKey, useContractOverview } from './queries';
import type { SpotCamera } from './spot-camera';
import { referenceArgs, type CameraBlock } from './spot-camera-flow';
import { SpotCameraScreen } from './SpotCameraScreen';
import { useCameraAccess, useShot } from './use-shot';

/**
 * The site lead's reference photo for a spot (sections 5.10 and 9.3; SR-74), during their own open
 * check-in and with signal: for a new spot, its name first, then the photo, then propose_photo_spot
 * and the photo sent through begin_reference_photo; for a live spot, a new reference to re-base it.
 * Both go to the client for approval. The ids are made once, so sending again after a lost answer
 * replays rather than proposing twice.
 */
export function SpotReferenceFlow({ contractId, spotId }: { contractId: string; spotId?: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const online = useOnline();
  const outbox = useOutbox();
  const queryClient = useQueryClient();
  const overview = useContractOverview(contractId);
  const access = useCameraAccess();
  const camera = useShot(outbox.phoneClock, outbox.anchor);
  const [newSpotId] = useState(() => Crypto.randomUUID());
  const [step, setStep] = useState<'name' | 'camera'>(spotId === undefined ? 'name' : 'camera');
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState<string>();
  const [notice, setNotice] = useState<string>();

  const seen = overview.data ? onPhone(overview.data, outbox.waiting, Date.now(), { anchor: outbox.anchor, readAt: overview.dataUpdatedAt }) : undefined;
  const lead = seen?.site_lead ?? null;
  const existing = spotId === undefined ? undefined : lead?.spots.find((spot) => spot.spot_id === spotId);
  let block: CameraBlock | undefined;
  if (seen !== undefined) {
    if (!seen.consents.photos) block = 'consent-off';
    // A proposed spot takes its reference again when the last never reached the client; a live one, a new one.
    else if (lead === null || (spotId !== undefined && (existing === undefined || (existing.status !== 'live' && existing.status !== 'proposed')))) block = 'spot-gone';
    else if (existing?.reference_waiting) block = 'reference-waiting';
    else if (openCheckIn(seen) === null) block = 'check-in-first';
  }
  const onBack = () => goBack(router);
  const projectName = seen?.contract.project_name ?? '';

  if (step === 'name') {
    return (
      <ProposeSpotScreen
        projectName={projectName}
        name={name}
        error={nameError}
        offline={!online}
        onChangeName={(text) => {
          setName(text);
          setNameError(undefined);
        }}
        onContinue={() => setStep('camera')}
        onBack={onBack}
      />
    );
  }

  const send = async () => {
    const shot = camera.shot;
    if (shot === null || seen === undefined || camera.busy) return;
    camera.setBusy(true);
    setNotice(undefined);
    try {
      const target = spotId ?? newSpotId;
      if (spotId === undefined) await command('propose_photo_spot', { p_id: newSpotId, p_project_id: seen.contract.project_id, p_name: name.trim() });
      const result = await outbox.sendReferencePhoto(referenceArgs({ ...shot, spotId: target, ...shot.photo }), shot.photo.uri);
      if (!result.ok) {
        setNotice(t(result.retry ? 'failure.needsSignal' : result.code === photoFileMissing ? 'camera.fileMissing' : failureKey({ code: result.code })));
        return;
      }
      camera.kept();
      await queryClient.invalidateQueries({ queryKey: contractOverviewKey(contractId) });
      onBack();
    } catch (error) {
      const line = t(failureKey(error));
      // A name already in use goes back to the name, with the shot kept.
      if ((error as { code?: unknown }).code === 'spot_name_taken') {
        setNameError(line);
        setStep('name');
      } else setNotice(line);
    } finally {
      camera.setBusy(false);
    }
  };

  const base: Omit<SpotCamera, 'phase'> = {
    projectName,
    spotName: existing?.name ?? name.trim(),
    done: 0,
    total: 0,
    reference: 'none',
    busy: camera.busy,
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
      mode="reference"
      view={view}
      viewfinder={
        showCamera ? (
          <CameraView ref={camera.camera} style={StyleSheet.absoluteFill} facing="back" mode="picture" animateShutter onCameraReady={camera.onCameraReady} />
        ) : null
      }
      reference={null}
      still={camera.shot ? <Image source={{ uri: camera.shot.photo.uri }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
      notice={notice ?? (online ? undefined : t('proposeSpot.offline'))}
      onBack={onBack}
      onTakePhoto={() => {
        setNotice(undefined);
        void camera.take().then((taken) => taken || setNotice(t('camera.shotFailed')));
      }}
      onRetake={() => {
        camera.retake();
        setNotice(undefined);
      }}
      onUsePhoto={online ? () => void send() : undefined}
      onOpenSettings={() => void Linking.openSettings().catch(() => {})}
      onCheckIn={() => router.replace({ pathname: '/work/[id]/check-in', params: { id: contractId } })}
      onOpenConsent={() => router.push('/settings/consents')}
      onRetry={() => void overview.refetch()}
    />
  );
}
