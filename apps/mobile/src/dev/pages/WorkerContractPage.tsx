import { router, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';

import type { TabItem } from '@/components/TabBar';
import { workerContractDemo, workerContractStates, type WorkerContractState } from '@/dev/fixtures/worker-contract';
import { WorkerContractScreen } from '@/features/work/WorkerContractScreen';

const isState = (value: unknown): value is WorkerContractState => typeof value === 'string' && Object.hasOwn(workerContractStates, value);

// The worker's active contract in one state, at /__states/worker-contract?state=<id>.
export default function WorkerContractPage() {
  const { t } = useTranslation();
  const { state: asked } = useLocalSearchParams<{ state?: string }>();

  const state: WorkerContractState = isState(asked) ? asked : 'photos-to-take';
  const demo = workerContractDemo[state] ?? {};
  const go = (next: WorkerContractState | undefined) => (next === undefined ? undefined : () => router.setParams({ state: next }));
  const toPicker = () => router.push('/__states');
  // The tabs a worker has today (src/lib/tabs.ts): Jobs, Messages, Earnings and Profile join with their slices.
  const tabs: TabItem[] = [
    { key: 'my-work', label: t('tabs.myWork'), icon: 'hard-hat', active: true, onPress: () => router.setParams({ state }) },
    { key: 'account', label: t('tabs.account'), icon: 'user-circle', onPress: toPicker },
  ];
  const openCamera = () => router.push({ pathname: '/__states/spot-camera', params: { state: 'framing' } });
  const answer = go(demo.answer);

  return (
    <WorkerContractScreen
      view={workerContractStates[state]}
      tabs={tabs}
      // "Check in" opens check-in and "Take photo" the camera; the other slab actions move the demo on.
      onSlabAction={
        state === 'not-checked-in'
          ? () => router.push({ pathname: '/__states/check-in', params: { state: 'improving' } })
          : workerContractStates[state].status === 'ready' && workerContractStates[state].contract.slab.kind === 'photos-to-take'
            ? openCamera
            : go(demo.slab)
      }
      onTakePhoto={demo.photo ? openCamera : undefined}
      onCheckOut={go(demo.checkOut)}
      onAnswerPayment={answer ? () => answer() : undefined}
      onRetry={go(demo.retry)}
      onPlacePin={() => router.push({ pathname: '/__states/pin', params: { state: 'looking' } })}
      onProposeSpot={() => router.push({ pathname: '/__states/pin', params: { state: 'propose-spot' } })}
      onNewReference={() => router.push({ pathname: '/__states/spot-camera', params: { state: 'reference' } })}
    />
  );
}
