import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';

import type { TabItem } from '@/components/TabBar';
import { workerContractDemo, workerContractStates, type WorkerContractState } from '@/dev/fixtures/worker-contract';
import { WorkerContractScreen } from '@/features/work/WorkerContractScreen';

const isState = (value: unknown): value is WorkerContractState => typeof value === 'string' && Object.hasOwn(workerContractStates, value);

// A dev-only page: the worker's active contract in one state, at /__states/worker-contract?state=<id>.
export default function WorkerContractStates() {
  const { t } = useTranslation();
  const { state: asked } = useLocalSearchParams<{ state?: string }>();
  if (!__DEV__) return <Redirect href="/" />;

  const state: WorkerContractState = isState(asked) ? asked : 'photos-to-take';
  const demo = workerContractDemo[state] ?? {};
  const go = (next: WorkerContractState | undefined) => (next === undefined ? undefined : () => router.setParams({ state: next }));
  const toPicker = () => router.push('/__states');
  // In the pilot track a crew member has My work, Earnings and Profile; job posts and chat come later.
  const tabs: TabItem[] = [
    { key: 'my-work', label: t('tabs.myWork'), icon: 'hard-hat', active: true, onPress: () => router.setParams({ state }) },
    { key: 'earnings', label: t('tabs.earnings'), icon: 'coins', onPress: toPicker },
    { key: 'profile', label: t('tabs.profile'), icon: 'user-circle', onPress: toPicker },
  ];
  const photo = go(demo.photo);
  const answer = go(demo.answer);

  return (
    <WorkerContractScreen
      view={workerContractStates[state]}
      tabs={tabs}
      // "Check in" opens check-in; the other slab actions move the demo on.
      onSlabAction={state === 'not-checked-in' ? () => router.push({ pathname: '/__states/check-in', params: { state: 'improving' } }) : go(demo.slab)}
      onTakePhoto={photo ? () => photo() : undefined}
      onCheckOut={go(demo.checkOut)}
      onAnswerPayment={answer ? () => answer() : undefined}
      onRetry={go(demo.retry)}
    />
  );
}
