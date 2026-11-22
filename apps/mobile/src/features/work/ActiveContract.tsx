import * as Crypto from 'expo-crypto';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { TabItem } from '@/components/TabBar';
import { useOutbox } from '@/features/outbox/OutboxProvider';
import { useOnline } from '@/lib/use-online';

import { checkOutArgs } from './check-in-flow';
import { onPhone, openCheckIn, withSiteRecord } from './contract-overview';
import { engagementContract, type Engagement } from './my-work';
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
 * outbox still holds, so a check-in or check-out made offline shows at once, saved on the phone.
 * Until the overview loads, or without it, the planned days P2 showed. "Check in" opens the
 * check-in; "Check out" saves the check-out, sent now or when there's signal. Both the My work tab
 * and the contract route open it.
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
  const seen = overview.data ? onPhone(overview.data, outbox.waiting, now.getTime()) : undefined;
  const contract = seen ? withSiteRecord(planned, seen) : planned;
  const open = seen ? openCheckIn(seen) : null;
  // Offline, the banner gives the older of the two saved copies.
  const savedAt = overview.data ? Math.min(workUpdatedAt, overview.dataUpdatedAt) : workUpdatedAt;

  const checkOut = async (checkInId: string) => {
    setFailure(undefined);
    try {
      const commandId = Crypto.randomUUID();
      const capturedAt = outbox.phoneClock.deviceNow();
      // It waits for its check-in while that is still on the phone.
      await outbox.save({ id: commandId, kind: 'check_out', createdAt: capturedAt.getTime(), args: checkOutArgs(checkInId, commandId, capturedAt), needs: checkInId });
    } catch {
      setFailure(t('work.checkOutFailed'));
    }
  };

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
      // The camera comes with the next part of step 6; until then the slab's only action is "Check in".
      onSlabAction={
        contract.slab.kind === 'not-checked-in' && outbox.ready
          ? () => router.push({ pathname: '/work/[id]/check-in', params: { id: engagement.contractId } })
          : undefined
      }
      onCheckOut={open !== null && outbox.ready ? () => void checkOut(open.id) : undefined}
      onRetry={() => {
        onRetryWork?.();
        void overview.refetch();
      }}
    />
  );
}
