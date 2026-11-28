import { router, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';

import type { TabItem } from '@/components/TabBar';
import { clientProjectDemo, clientProjectPhotos, clientProjectStates, type ClientProjectState } from '@/dev/fixtures/client-project';
import { SampleSitePhoto } from '@/dev/SampleSitePhoto';
import { ClientProjectScreen } from '@/features/projects/ClientProjectScreen';

const isState = (value: unknown): value is ClientProjectState => typeof value === 'string' && Object.hasOwn(clientProjectStates, value);
const isSpot = (value: string): value is keyof typeof clientProjectPhotos => Object.hasOwn(clientProjectPhotos, value);

// The client's project screen in one state, at /__states/client-project?state=<id>. Each control
// moves the demo to another state, so nothing on the page is dead.
export default function ClientProjectPage() {
  const { t } = useTranslation();
  const { state: asked } = useLocalSearchParams<{ state?: string }>();

  const state: ClientProjectState = isState(asked) ? asked : 'site-record';
  const demo = clientProjectDemo[state] ?? {};
  const go = (next: ClientProjectState | undefined) => (next === undefined ? undefined : () => router.setParams({ state: next }));
  const toPicker = () => router.push('/__states');
  // The tabs a client has today (src/lib/tabs.ts): Payments joins with slices 2.5 and 2.6.
  const tabs: TabItem[] = [
    { key: 'projects', label: t('tabs.projects'), icon: 'house', active: true, onPress: () => router.setParams({ state }) },
    { key: 'account', label: t('tabs.account'), icon: 'user-circle', onPress: toPicker },
  ];
  const review = go(demo.review);
  const record = go(demo.record);

  return (
    <ClientProjectScreen
      view={clientProjectStates[state]}
      tabs={tabs}
      renderPhoto={(spotId) => (isSpot(spotId) ? <SampleSitePhoto {...clientProjectPhotos[spotId]} /> : null)}
      // "Review Kofi's milestone 2" opens the approval screen; the other slab actions move the demo on.
      onSlabAction={state === 'item-waiting' ? () => router.push('/__states/approval') : go(demo.slab)}
      onOpenSpot={(spot) => router.push({ pathname: '/__states/spot-series', params: { spot } })}
      onReviewWeek={review ? () => review() : undefined}
      onRecordPayment={record ? () => record() : undefined}
      onRetry={go(demo.retry)}
    />
  );
}
