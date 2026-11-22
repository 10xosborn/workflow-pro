import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { ActiveContract } from '@/features/work/ActiveContract';
import { useMyWork } from '@/features/work/queries';
import { WorkerContractScreen } from '@/features/work/WorkerContractScreen';
import { useSession } from '@/lib/session';
import { useRoleTabs } from '@/lib/tabs';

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
  const work = useMyWork(userId);
  const tabs = useRoleTabs('worker', 'my-work') ?? [];
  const back = { label: t('work.list.back'), onPress: () => (router.canGoBack() ? router.back() : router.replace('/work')) };

  const engagement = work.data?.find((row) => row.contractId === id);
  // A contract that's no longer active leaves the list, and My work shows what's left.
  if (work.data && engagement === undefined) return <Redirect href="/work" />;
  if (engagement) {
    return <ActiveContract engagement={engagement} workUpdatedAt={work.dataUpdatedAt} tabs={tabs} back={back} onRetryWork={() => void work.refetch()} />;
  }
  return <WorkerContractScreen view={work.isError ? { status: 'error' } : { status: 'loading' }} tabs={tabs} onRetry={() => void work.refetch()} back={back} />;
}
