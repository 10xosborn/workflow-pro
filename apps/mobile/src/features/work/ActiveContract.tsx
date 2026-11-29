import * as Crypto from 'expo-crypto';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { TabItem } from '@/components/TabBar';
import { useOutbox } from '@/features/outbox/OutboxProvider';
import { useOnline } from '@/lib/use-online';

import { checkOutArgs } from './check-in-flow';
import { onPhone, openCheckIn, withSiteRecord } from './contract-overview';
import { engagementContract, type Engagement } from './my-work';
import { keepOverlays } from './photo-file';
import { useContractOverview } from './queries';
import { WorkerContractScreen } from './WorkerContractScreen';

export type ActiveContractProps = {
  engagement: Engagement;
  /** When my_work() last loaded, for the offline banner. */
  workUpdatedAt: number;
  tabs: TabItem[];
  notice?: string;
  back?: { label: string; onPress: () => void };
  onRetryWork?: () => void;
};

/**
 * One active contract on its screen (P3 build sheet, step 6): P2's terms from my_work(), with the
 * site record from contract_overview() laid over them once it has loaded, and over that what the
 * outbox still holds, so a check-in, photo or check-out made offline shows at once, saved on the
 * phone. Until the overview loads, or without it, the planned days P2 showed. "Check in" opens the
 * check-in and "Take photo" the spot camera; "Check out" saves the check-out, sent now or when
 * there's signal. With signal, each live spot's overlay photo is kept on the phone for the camera
 * to line up with offline. Both the My work tab and the contract route open it.
 */
export function ActiveContract({ engagement, workUpdatedAt, tabs, notice, back, onRetryWork }: ActiveContractProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const online = useOnline();
  const outbox = useOutbox();
  const overview = useContractOverview(engagement.contractId);
  const [failure, setFailure] = useState<string>();
  const now = new Date();
  const planned = engagementContract(engagement, now);
  const seen = overview.data ? onPhone(overview.data, outbox.waiting, now.getTime(), { anchor: outbox.anchor, readAt: overview.dataUpdatedAt }) : undefined;
  const contract = seen ? withSiteRecord(planned, seen) : planned;
  const open = seen ? openCheckIn(seen) : null;
  // Each live spot's overlay, kept on the phone while there's signal to fetch it.
  const overlays = (overview.data?.spots ?? [])
    .map((spot) => spot.overlay ?? spot.reference)
    .filter((photo) => photo !== null)
    .map((photo) => ({ photoId: photo.photo_id, path: photo.path }));
  const overlayKey = overlays.map((photo) => photo.photoId).join(',');
  useEffect(() => {
    if (!online || overlays.length === 0) return;
    void keepOverlays(overlays).catch(() => {});
    // The key names the photos; the list itself is new on each render.
  }, [online, overlayKey]);

  // Offline, the banner gives the older of the two saved copies.
  const savedAt = overview.data ? Math.min(workUpdatedAt, overview.dataUpdatedAt) : workUpdatedAt;

  const checkOut = async (checkInId: string) => {
    setFailure(undefined);
    try {
      const commandId = Crypto.randomUUID();
      const capturedAt = outbox.phoneClock.deviceNow();
      // It waits for its check-in while that is still on the phone.
      await outbox.save({
        id: commandId,
        kind: 'check_out',
        contractId: engagement.contractId,
        createdAt: capturedAt.getTime(),
        args: checkOutArgs(checkInId, commandId, capturedAt),
        needs: checkInId,
      });
    } catch {
      setFailure(t('work.checkOutFailed'));
    }
  };

  // The site lead's tools work on site, during their own open check-in (section 5.10).
  const onSite = open !== null && seen?.contract.is_site_lead === true && outbox.ready;
  const id = engagement.contractId;

  const takePhoto = (spotId: string) => router.push({ pathname: '/work/[id]/camera/[spotId]', params: { id: engagement.contractId, spotId } });
  const slab = contract.slab;
  const slabAction = !outbox.ready
    ? undefined
    : slab.kind === 'not-checked-in'
      ? () => router.push({ pathname: '/work/[id]/check-in', params: { id: engagement.contractId } })
      : slab.kind === 'photos-to-take'
        ? () => takePhoto(slab.nextSpotId)
        : undefined;

  return (
    <WorkerContractScreen
      view={{
        status: 'ready',
        contract,
        offlineSince: online ? undefined : new Date(savedAt).toISOString(),
      }}
      tabs={tabs}
      notice={failure ?? notice}
      back={back}
      onSlabAction={slabAction}
      onTakePhoto={open !== null && outbox.ready ? takePhoto : undefined}
      onCheckOut={open !== null && outbox.ready ? () => void checkOut(open.id) : undefined}
      notAccepted={outbox.notAccepted.length}
      onPlacePin={onSite ? () => router.push({ pathname: '/work/[id]/pin', params: { id } }) : undefined}
      onProposeSpot={onSite ? () => router.push({ pathname: '/work/[id]/spots/new', params: { id } }) : undefined}
      onNewReference={onSite ? (spotId) => router.push({ pathname: '/work/[id]/spots/[spotId]/reference', params: { id, spotId } }) : undefined}
      onOpenSending={() => router.push('/sending')}
      onRetry={() => {
        onRetryWork?.();
        void overview.refetch();
      }}
    />
  );
}
