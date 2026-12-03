import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { TabItem } from '@/components/TabBar';
import { employerStates, type EmployerState, type EmployerStateName } from '@/dev/fixtures/employer';
import { AccountScreen } from '@/features/account/AccountScreen';
import type { OrgType } from '@/features/employer/employer';
import type { OrgProfileValues } from '@/features/employer/employer-profile';
import { EmployerSetupScreen } from '@/features/employer/EmployerSetupScreen';
import { EmployerStateScreen } from '@/features/employer/EmployerStateScreen';
import { OrgProfileScreen } from '@/features/employer/OrgProfileScreen';

const isState = (value: unknown): value is EmployerStateName => typeof value === 'string' && Object.hasOwn(employerStates, value);

// Combined slice 1's employer screens in one state, at /__states/employer?state=<id>. Choices and
// fields change as they would; the actions move the demo to the state they lead to.
export default function EmployerPage() {
  const { t } = useTranslation();
  const { state: asked } = useLocalSearchParams<{ state?: string }>();
  const name: EmployerStateName = isState(asked) ? asked : 'setup-new';
  const state: EmployerState = employerStates[name];
  const go = (next: EmployerStateName) => () => router.setParams({ state: next });
  const toPicker = () => router.push('/__states');

  // What's chosen and typed stays while the state does.
  const [type, setType] = useState<OrgType | null>(null);
  const [setupName, setSetupName] = useState<string | null>(null);
  const [values, setValues] = useState<OrgProfileValues | null>(null);
  useEffect(() => {
    setType(null);
    setSetupName(null);
    setValues(null);
  }, [name]);

  if (state.screen === 'setup') {
    return (
      <EmployerSetupScreen
        view={{ ...state.view, type: type ?? state.view.type, name: setupName ?? state.view.name }}
        offline={state.offline}
        onChooseType={setType}
        onChangeName={setSetupName}
        onSave={go((type ?? state.view.type) === 'individual' ? 'profile-individual' : 'profile-company-new')}
        onBack={toPicker}
      />
    );
  }
  if (state.screen === 'profile') {
    return (
      <OrgProfileScreen
        view={{ ...state.view, values: values ?? state.view.values }}
        offline={state.offline}
        onChange={setValues}
        onPlaceQuery={(query) => router.setParams({ state: query.trim().length >= 2 ? 'profile-area-results' : 'profile-company' })}
        onSave={go(state.view.type === 'individual' ? 'account-individual' : 'account-unverified')}
        onBack={toPicker}
      />
    );
  }
  if (state.screen === 'loading' || state.screen === 'error') {
    return <EmployerStateScreen status={state.screen} title={t('employer.profile.companyTitle')} onRetry={go('profile-company')} onBack={toPicker} />;
  }
  const tabs: TabItem[] = [
    { key: 'projects', label: t('tabs.projects'), icon: 'house', onPress: () => router.push({ pathname: '/__states/projects', params: { state: 'list-several' } }) },
    { key: 'account', label: t('tabs.account'), icon: 'user-circle', active: true, onPress: toPicker },
  ];
  return (
    <AccountScreen
      view={{ status: 'ready', role: 'employer', signedInWith: '024 123 4567', switching: false, signingOut: false }}
      employer={state.employer}
      onRetryEmployer={go('account-unverified')}
      onSetUpEmployer={go('setup-new')}
      onEditEmployer={go('profile-company')}
      onSwitchRole={toPicker}
      onSignOut={toPicker}
      tabs={tabs}
    />
  );
}
