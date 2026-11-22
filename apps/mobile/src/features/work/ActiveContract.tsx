import type { TabItem } from '@/components/TabBar';
import { useOnline } from '@/lib/use-online';

import { withSiteRecord } from './contract-overview';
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
 * site record from contract_overview() laid over them once it has loaded; until then, or without
 * it, the planned days P2 showed. Both the My work tab and the contract route open it.
 */
export function ActiveContract({ engagement, workUpdatedAt, tabs, notice, back, onRetryWork }: ActiveContractProps) {
  const online = useOnline();
  const overview = useContractOverview(engagement.contractId);
  const now = new Date();
  const contract = engagementContract(engagement, now);
  // Offline, the banner gives the older of the two saved copies.
  const savedAt = overview.data ? Math.min(workUpdatedAt, overview.dataUpdatedAt) : workUpdatedAt;
  return (
    <WorkerContractScreen
      view={{
        status: 'ready',
        contract: overview.data ? withSiteRecord(contract, overview.data) : contract,
        offlineSince: online ? undefined : new Date(savedAt).toISOString(),
      }}
      tabs={tabs}
      notice={notice}
      back={back}
      onRetry={() => {
        onRetryWork?.();
        void overview.refetch();
      }}
    />
  );
}
