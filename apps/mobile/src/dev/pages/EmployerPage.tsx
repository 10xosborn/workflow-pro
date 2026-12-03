import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking } from 'react-native';

import type { TabItem } from '@/components/TabBar';
import { sampleCardPhoto } from '@/dev/fixtures/documents';
import { employerStates, type EmployerState, type EmployerStateName } from '@/dev/fixtures/employer';
import { AccountScreen } from '@/features/account/AccountScreen';
import { prefsFor, type NoticePref } from '@/features/account/notice-settings';
import { NoticeSettingsScreen } from '@/features/account/NoticeSettingsScreen';
import type { CompanyDocumentType } from '@/features/documents/documents';
import { DocumentsScreen } from '@/features/documents/DocumentsScreen';
import { CompanyAddDocumentScreen } from '@/features/employer/CompanyAddDocumentScreen';
import type { CompanyAddValues } from '@/features/employer/company-documents';
import { CompanyDocumentsScreen } from '@/features/employer/CompanyDocumentsScreen';
import type { OrgType } from '@/features/employer/employer';
import type { OrgProfileValues } from '@/features/employer/employer-profile';
import { EmployerSetupScreen } from '@/features/employer/EmployerSetupScreen';
import { EmployerStateScreen } from '@/features/employer/EmployerStateScreen';
import { InvitesScreen } from '@/features/employer/InvitesScreen';
import { OrgProfileScreen } from '@/features/employer/OrgProfileScreen';
import type { InviteValues } from '@/features/employer/team';
import { TeamScreen } from '@/features/employer/TeamScreen';

const isState = (value: unknown): value is EmployerStateName => typeof value === 'string' && Object.hasOwn(employerStates, value);
const addState: Record<CompanyDocumentType, EmployerStateName> = {
  business_registration: 'documents-add-registration',
  tin_certificate: 'documents-add-tin',
  director_id: 'documents-add-director',
  insurance: 'documents-add-insurance',
  licence: 'documents-add-licence',
};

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
  const [invite, setInvite] = useState<InviteValues | null>(null);
  const [prefs, setPrefs] = useState<NoticePref[] | null>(null);
  const [addValues, setAddValues] = useState<CompanyAddValues | null>(null);
  useEffect(() => {
    setPrefs(null);
    setAddValues(null);
    setType(null);
    setSetupName(null);
    setValues(null);
    setInvite(null);
  }, [name]);

  if (state.screen === 'team') {
    const view = state.view.status === 'ready' && invite ? { ...state.view, invite } : state.view;
    return (
      <TeamScreen
        view={view}
        offline={state.offline}
        onRetry={go('team-owner')}
        onBack={go('account-verified')}
        onInviteChange={setInvite}
        onSendInvite={go('team-invite-sending')}
        onResend={go('team-owner')}
        onWithdraw={go('team-owner')}
        onStartChange={(profileId) => router.setParams({ state: profileId ? 'team-owner-changing' : 'team-owner' })}
        onSetRole={go('team-owner')}
        onStartRemove={(profileId) => router.setParams({ state: profileId ? 'team-owner-removing' : 'team-owner' })}
        onRemove={go('team-owner')}
      />
    );
  }

  if (state.screen === 'notices') {
    const view = state.view.status === 'ready' && prefs ? { ...state.view, prefs } : state.view;
    return (
      <NoticeSettingsScreen
        view={view}
        offline={state.offline}
        onRetry={go('notices-employer')}
        onBack={go('account-verified')}
        onToggle={(row, channel, enabled) => {
          if (view.status !== 'ready') return;
          const changes = prefsFor(row, channel, enabled);
          setPrefs([...view.prefs.filter((pref) => !changes.some((change) => change.type === pref.type && change.channel === pref.channel)), ...changes]);
        }}
      />
    );
  }

  if (state.screen === 'company-documents') {
    return (
      <CompanyDocumentsScreen
        view={state.view}
        offline={state.offline ?? false}
        onAdd={(documentType) => go(addState[documentType])()}
        onRemove={go('documents-company-some')}
        onRetry={go('documents-company-some')}
        onBack={go('account-rejected')}
      />
    );
  }

  if (state.screen === 'individual-documents') {
    return (
      <DocumentsScreen
        forEmployer
        view={state.view}
        offline={state.offline ?? false}
        onAdd={(kind) => router.push({ pathname: '/__states/documents', params: { state: kind === 'selfie' ? 'add-selfie' : 'add-id' } })}
        onRemove={go('documents-individual')}
        onRetry={go('documents-individual')}
        onBack={go('account-individual')}
      />
    );
  }

  if (state.screen === 'company-add') {
    const current = addValues ?? state.values;
    return (
      <CompanyAddDocumentScreen
        type={state.type}
        values={current}
        problems={state.problems}
        sending={state.sending ?? false}
        offline={state.offline ?? false}
        error={state.error}
        onChange={setAddValues}
        onPhoto={(side) => setAddValues({ ...current, photos: { ...current.photos, [side]: sampleCardPhoto } })}
        onSend={go('documents-company-some')}
        onBack={go('documents-company-some')}
        onOpenSettings={() => void Linking.openSettings().catch(() => {})}
      />
    );
  }

  if (state.screen === 'invites') {
    return (
      <InvitesScreen
        view={state.view}
        offline={state.offline}
        onRetry={go('invites-one')}
        onAccept={go('account-hiring-manager')}
        onDecline={go('invites-none')}
        onDone={go('account-none')}
      />
    );
  }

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
        onChooseLogo={go('profile-company-logo')}
        onRemoveLogo={go('profile-company')}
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
      invitesWaiting={'invitesWaiting' in state ? state.invitesWaiting : 0}
      onOpenInvites={go('invites-one')}
      onOpenNotices={go('notices-employer')}
      onRetryEmployer={go('account-unverified')}
      onSetUpEmployer={go('setup-new')}
      onEditEmployer={go('profile-company')}
      onOpenEmployerDocuments={go(state.employer.status === 'ready' && state.employer.type === 'individual' ? 'documents-individual' : 'documents-company-some')}
      onOpenTeam={go('team-owner')}
      onSwitchRole={toPicker}
      onSignOut={toPicker}
      tabs={tabs}
    />
  );
}
