import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { TabItem } from '@/components/TabBar';
import { myWorkStates, type MyWorkState, type MyWorkStateName } from '@/dev/fixtures/my-work';
import { ConfirmWorkScreen } from '@/features/work/ConfirmWorkScreen';
import { MyWorkScreen } from '@/features/work/MyWorkScreen';
import { WorkerContractScreen } from '@/features/work/WorkerContractScreen';

const isState = (value: unknown): value is MyWorkStateName => typeof value === 'string' && Object.hasOwn(myWorkStates, value);

// P2's worker screens in one state, at /__states/my-work?state=<id>. The note's field changes as it
// would; the other controls move the demo to another state, so nothing on the page is dead.
export default function MyWorkPage() {
  const { t } = useTranslation();
  const { state: asked } = useLocalSearchParams<{ state?: string }>();
  const name: MyWorkStateName = isState(asked) ? asked : 'confirm-weekly';
  const state: MyWorkState = myWorkStates[name];
  const go = (next: MyWorkStateName) => () => router.setParams({ state: next });
  const tabs: TabItem[] = [
    { key: 'my-work', label: t('tabs.myWork'), icon: 'hard-hat', active: true, onPress: go('list-several') },
    { key: 'account', label: t('tabs.account'), icon: 'user-circle', onPress: () => router.push('/__states') },
  ];
  const notice = 'notice' in state && state.notice ? t('work.confirm.sent') : undefined;

  const [reason, setReason] = useState<string | null>(null);
  useEffect(() => setReason(null), [name]);

  if (state.screen === 'confirm') {
    const view = state.view.step === 'reason' ? { ...state.view, reason: reason ?? state.view.reason } : state.view;
    return (
      <ConfirmWorkScreen
        view={view}
        tabs={tabs}
        offline={state.offline}
        onConfirm={go('contract-starts')}
        onSomethingWrong={go('reason-empty')}
        onReasonChange={setReason}
        onSend={go('list-empty-sent')}
        onKeep={go('confirm-weekly')}
      />
    );
  }
  if (state.screen === 'list') {
    return <MyWorkScreen view={state.view} tabs={tabs} offline={state.offline} notice={notice} onRetry={go('list-several')} onOpen={go('contract-today')} />;
  }
  return (
    <WorkerContractScreen
      view={state.view}
      tabs={tabs}
      notice={notice}
      onRetry={go('contract-starts')}
      back={state.back ? { label: t('work.list.back'), onPress: go('list-several') } : undefined}
    />
  );
}
