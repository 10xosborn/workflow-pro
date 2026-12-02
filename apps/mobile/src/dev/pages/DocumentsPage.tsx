import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking } from 'react-native';

import { Text } from '@/components/Text';
import { documentsStates, sampleCardPhoto, sampleSelfiePhoto, type DocumentsState, type DocumentsStateName } from '@/dev/fixtures/documents';
import { AddDocumentScreen } from '@/features/documents/AddDocumentScreen';
import { DocumentsPanel, DocumentsScreen } from '@/features/documents/DocumentsScreen';
import type { AddKind, AddValues } from '@/features/documents/documents';
import { ProfileStepFrame, StepsContext } from '@/features/profile/ProfileStepFrame';
import { stepsFor } from '@/features/profile/worker-profile';

const isState = (value: unknown): value is DocumentsStateName => typeof value === 'string' && Object.hasOwn(documentsStates, value);
const addState: Record<AddKind, DocumentsStateName> = { id: 'add-id', selfie: 'add-selfie', certificate: 'add-certificate' };

// Slice 1.3's documents in one state, at /__states/documents?state=<id>. Choices and fields change
// as they would; the actions move the demo to the state they lead to, so nothing on the page is dead.
export default function DocumentsPage() {
  const { t } = useTranslation();
  const { state: asked } = useLocalSearchParams<{ state?: string }>();
  const name: DocumentsStateName = isState(asked) ? asked : 'list-verified';
  const state: DocumentsState = documentsStates[name];
  const go = (next: DocumentsStateName) => () => router.setParams({ state: next });
  const toProfile = () => router.push({ pathname: '/__states/profile', params: { state: 'tab-published' } });

  // The add flow keeps what's chosen and typed while the state stays the same.
  const [values, setValues] = useState<AddValues | null>(state.screen === 'add' ? state.values : null);
  useEffect(() => setValues(state.screen === 'add' ? state.values : null), [state]);

  if (state.screen === 'list') {
    return (
      <DocumentsScreen
        view={state.view}
        offline={state.offline ?? false}
        onAdd={(kind) => go(addState[kind])()}
        onRemove={go('list-empty')}
        onRetry={go('list-verified')}
        onBack={toProfile}
      />
    );
  }
  if (state.screen === 'add') {
    const current = values ?? state.values;
    return (
      <AddDocumentScreen
        kind={state.kind}
        values={current}
        problems={state.problems ?? {}}
        photoProblem={state.photoProblem}
        sending={state.sending ?? false}
        offline={state.offline ?? false}
        error={state.error}
        onChange={setValues}
        onPhoto={(side) => setValues({ ...current, photos: { ...current.photos, [side]: state.kind === 'selfie' ? sampleSelfiePhoto : sampleCardPhoto } })}
        onSend={go('list-waiting')}
        onBack={go('list-verified')}
        onOpenSettings={() => void Linking.openSettings().catch(() => {})}
      />
    );
  }
  return (
    <StepsContext.Provider value={stepsFor(true)}>
      <ProfileStepFrame
        step="verify"
        mode="build"
        offline={state.offline ?? false}
        action={{ label: state.documents.length > 0 ? t('profile.verify.goOn') : t('profile.verify.later'), onPress: () => router.push({ pathname: '/__states/profile', params: { state: 'availability-start' } }) }}
        back={{ label: t('profile.build.backToStep', { step: t('profile.step.trade.title') }), onPress: () => router.push({ pathname: '/__states/profile', params: { state: 'trade-chosen' } }) }}
      >
        <Text color="ink-secondary">{t('profile.verify.intro')}</Text>
        <DocumentsPanel
          view={{ status: 'ready', documents: state.documents, removingId: null }}
          offline={state.offline ?? false}
          onAdd={(kind) => go(addState[kind])()}
          onRemove={go('verify-start')}
          intro={false}
        />
      </ProfileStepFrame>
    </StepsContext.Provider>
  );
}
