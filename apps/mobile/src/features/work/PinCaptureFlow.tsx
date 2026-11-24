import { useMutation, useQueryClient } from '@tanstack/react-query';
import * as Crypto from 'expo-crypto';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking } from 'react-native';

import { failureKey } from '@/features/account/failures';
import { useOutbox } from '@/features/outbox/OutboxProvider';
import { goBack } from '@/lib/back';
import { useOnline } from '@/lib/use-online';

import { readingsOf } from './check-in-flow';
import { command } from './commands';
import { onPhone, openCheckIn } from './contract-overview';
import { failedPinArgs, pinProgress, pinWindowMs, proposePinArgs } from './pin-capture';
import { PinCaptureScreen, type PinBlock, type PinCaptureView } from './PinCaptureScreen';
import { contractOverviewKey, useContractOverview } from './queries';
import { useLocationSampling } from './use-location-sampling';

/**
 * Placing the site pin (sections 5.10 and 14; SR-26; DS-17), for the site lead during their own
 * open check-in: up to 60 seconds of readings, then propose_site_pin with the version the screen
 * showed. A minute without 3 good readings is recorded once, so the client may place the pin by
 * hand. Both need signal; nothing here goes through the outbox (section 12).
 */
export function PinCaptureFlow({ contractId }: { contractId: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const online = useOnline();
  const outbox = useOutbox();
  const queryClient = useQueryClient();
  const overview = useContractOverview(contractId);
  const [notice, setNotice] = useState<string>();
  // One id per try, so a resend after a lost answer replays instead of proposing twice.
  const [tryId, setTryId] = useState(() => Crypto.randomUUID());

  const seen = overview.data ? onPhone(overview.data, outbox.waiting, Date.now(), { anchor: outbox.anchor, readAt: overview.dataUpdatedAt }) : undefined;
  const lead = seen?.site_lead ?? null;
  let block: PinBlock | undefined;
  if (seen !== undefined) {
    if (!seen.contract.is_site_lead || lead === null) block = 'not-site-lead';
    else if (lead.pin_status !== 'none') block = lead.pin_status;
    else if (openCheckIn(seen) === null) block = 'check-in-first';
  }
  const { sampling, restart } = useLocationSampling(seen !== undefined && block === undefined, pinWindowMs);
  const progress = pinProgress(readingsOf(sampling), sampling.phase === 'done');

  const reread = () => queryClient.invalidateQueries({ queryKey: contractOverviewKey(contractId) });
  const propose = useMutation({
    mutationFn: () => {
      if (seen === undefined || lead === null || progress.kind !== 'ready') throw new Error('nothing to propose');
      return command('propose_site_pin', proposePinArgs(seen.contract.project_id, lead.pin_version, tryId, progress));
    },
    onSuccess: async () => {
      await reread();
      goBack(router);
    },
    onError: (error) => {
      setNotice(t(failureKey(error)));
      void reread();
    },
  });

  // A minute without enough good readings is recorded once per try, when there's signal to.
  const recorded = useRef<string | null>(null);
  useEffect(() => {
    if (progress.kind !== 'failed' || !online || seen === undefined || recorded.current === tryId) return;
    recorded.current = tryId;
    void command('record_failed_pin_capture', failedPinArgs(seen.contract.project_id, tryId, progress))
      .then(() => reread())
      .catch(() => {});
  });

  const projectName = seen?.contract.project_name ?? '';
  let view: PinCaptureView;
  if (seen === undefined) view = overview.isError ? { status: 'error', projectName } : { status: 'loading', projectName };
  else if (block !== undefined) view = { status: 'blocked', projectName, block };
  else if (sampling.phase === 'denied') view = { status: 'blocked', projectName, block: 'permission-off' };
  else if (sampling.phase === 'approximate') view = { status: 'blocked', projectName, block: 'approximate' };
  else view = { status: 'ready', projectName, progress, sending: propose.isPending };

  return (
    <PinCaptureScreen
      view={view}
      offline={!online}
      notice={notice}
      onBack={() => goBack(router)}
      onPropose={() => {
        setNotice(undefined);
        propose.mutate();
      }}
      onTryAgain={() => {
        setNotice(undefined);
        setTryId(Crypto.randomUUID());
        restart();
      }}
      onOpenSettings={() => void Linking.openSettings().catch(() => {})}
      onRetry={() => void overview.refetch()}
    />
  );
}
