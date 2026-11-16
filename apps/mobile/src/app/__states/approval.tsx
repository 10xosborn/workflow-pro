import { Redirect, router, useLocalSearchParams } from 'expo-router';

import { approvalStates, type ApprovalState } from '@/dev/fixtures/approval';
import { ApprovalScreen } from '@/features/projects/ApprovalScreen';

const isState = (value: unknown): value is ApprovalState => typeof value === 'string' && Object.hasOwn(approvalStates, value);

// A dev-only page: the approval screen in one state, at /__states/approval?state=<id>. Each control
// moves the demo on, so nothing on the page is dead.
export default function ApprovalStates() {
  const { state: asked } = useLocalSearchParams<{ state?: string }>();
  if (!__DEV__) return <Redirect href="/" />;

  const state: ApprovalState = isState(asked) ? asked : 'waiting';
  const toProject = (projectState: string) => () => router.push({ pathname: '/__states/client-project', params: { state: projectState } });
  const backToProject = () => (router.canGoBack() ? router.back() : router.push('/__states/client-project'));
  return (
    <ApprovalScreen
      view={approvalStates[state]}
      onBack={backToProject}
      onApprove={() => router.setParams({ state: 'approved' })}
      onRecordPayment={toProject('up-to-date')}
      onRequestChanges={toProject('up-to-date')}
      onOpenRecord={backToProject}
      onRetry={state === 'error' ? () => router.setParams({ state: 'waiting' }) : undefined}
    />
  );
}
