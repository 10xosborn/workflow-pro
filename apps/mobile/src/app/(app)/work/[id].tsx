import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { engagementContract } from '@/features/work/my-work';
import { useMyWork } from '@/features/work/queries';
import type { WorkerContractView } from '@/features/work/worker-contract';
import { WorkerContractScreen } from '@/features/work/WorkerContractScreen';
import { useSession } from '@/lib/session';
import { useRoleTabs } from '@/lib/tabs';
import { useOnline } from '@/lib/use-online';

export default function WorkContractRoute() {
  const session = useSession();
  // The guard opens the app only with a session.
  if (session.status !== 'signed_in') return null;
  return <WorkContract userId={session.session.user.id} />;
}

/** One of several engagements, opened from the My work list. */
function WorkContract({ userId }: { userId: string }) {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const router = useRouter();
  const online = useOnline();
  const work = useMyWork(userId);
  const tabs = useRoleTabs('worker', 'my-work') ?? [];

  const engagement = work.data?.find((row) => row.contractId === id);
  // A contract that's no longer active leaves the list, and My work shows what's left.
  if (work.data && engagement === undefined) return <Redirect href="/work" />;

  let view: WorkerContractView;
  if (engagement) {
    view = { status: 'ready', contract: engagementContract(engagement, new Date()), offlineSince: online ? undefined : new Date(work.dataUpdatedAt).toISOString() };
  } else if (work.isError) view = { status: 'error' };
  else view = { status: 'loading' };

  return (
    <WorkerContractScreen
      view={view}
      tabs={tabs}
      onRetry={() => void work.refetch()}
      back={{ label: t('work.list.back'), onPress: () => (router.canGoBack() ? router.back() : router.replace('/work')) }}
    />
  );
}
