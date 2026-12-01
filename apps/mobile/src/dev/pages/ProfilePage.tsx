import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking } from 'react-native';

import type { TabItem } from '@/components/TabBar';
import { profileStates, type ProfileState, type ProfileStateName } from '@/dev/fixtures/profile';
import { AboutStepScreen } from '@/features/profile/AboutStepScreen';
import { AvailabilityStepScreen } from '@/features/profile/AvailabilityStepScreen';
import { ProfileScreen } from '@/features/profile/ProfileScreen';
import { ReviewStepScreen } from '@/features/profile/ReviewStepScreen';
import { TradeStepScreen } from '@/features/profile/TradeStepScreen';

const isState = (value: unknown): value is ProfileStateName => typeof value === 'string' && Object.hasOwn(profileStates, value);

// Slice 1.2's worker profile in one state, at /__states/profile?state=<id>. Fields and choices change
// as they would; the actions move the demo to the state they lead to, so nothing on the page is dead.
export default function ProfilePage() {
  const { t } = useTranslation();
  const { state: asked } = useLocalSearchParams<{ state?: string }>();
  const name: ProfileStateName = isState(asked) ? asked : 'about-start';
  const state: ProfileState = profileStates[name];
  const go = (next: ProfileStateName) => () => router.setParams({ state: next });
  const back = { label: t('profile.build.backToProfile'), onPress: go('tab-started') };
  const tabs: TabItem[] = [
    { key: 'my-work', label: t('tabs.myWork'), icon: 'hard-hat', onPress: () => router.push('/__states') },
    { key: 'profile', label: t('tabs.profile'), icon: 'user-circle', active: true, onPress: go('tab-published') },
  ];

  // The fields keep what's typed while the state stays the same.
  const [view, setView] = useState(state.view);
  useEffect(() => setView(state.view), [state.view]);
  const offline = state.offline ?? false;

  if (state.screen === 'about') {
    const about = view as typeof state.view;
    return (
      <AboutStepScreen
        view={about}
        offline={offline}
        onChange={(values) => setView({ ...about, values })}
        onPlaceQuery={(placeQuery) => setView({ ...about, placeQuery })}
        onTakePortrait={go('about-camera-denied')}
        onChoosePortrait={go('about-filled')}
        onRemovePortrait={go('about-filled')}
        onOpenSettings={() => void Linking.openSettings().catch(() => {})}
        onCodeChange={(code) => setView({ ...about, emailCode: about.emailCode ? { ...about.emailCode, code } : undefined })}
        onConfirmEmail={go('trade-start')}
        onSkipEmail={go('trade-start')}
        onSave={go('trade-start')}
        back={back}
      />
    );
  }
  if (state.screen === 'trade') {
    const trade = view as typeof state.view;
    return (
      <TradeStepScreen
        view={trade}
        offline={offline}
        onChange={(values) => setView({ ...trade, values })}
        onCustomOpen={(tradeId) => setView({ ...trade, custom: { tradeId, name: '', adding: false } })}
        onCustomName={(customName) => setView({ ...trade, custom: trade.custom ? { ...trade.custom, name: customName } : null })}
        onAddCustom={go('trade-chosen')}
        onHistoryOpen={() => setView({ ...trade, historyDraft: { role: '', company: '', years: '', town: '', problems: {}, adding: false } })}
        onHistoryChange={(input) => setView({ ...trade, historyDraft: trade.historyDraft ? { ...trade.historyDraft, ...input } : null })}
        onAddHistory={go('trade-chosen')}
        onHistoryCancel={() => setView({ ...trade, historyDraft: null })}
        onRemoveHistory={go('trade-chosen')}
        onSave={go('availability-start')}
        back={{ label: t('profile.build.backToStep', { step: t('profile.step.about.title') }), onPress: go('about-filled') }}
      />
    );
  }
  if (state.screen === 'availability') {
    const availability = view as typeof state.view;
    return (
      <AvailabilityStepScreen
        view={availability}
        offline={offline}
        onChange={(values) => setView({ ...availability, values })}
        onSave={go('review-ready')}
        back={{ label: t('profile.build.backToStep', { step: t('profile.step.trade.title') }), onPress: go('trade-chosen') }}
      />
    );
  }
  if (state.screen === 'review') {
    return (
      <ReviewStepScreen
        view={state.view}
        offline={offline}
        onPublish={go('tab-published')}
        onAdd={go('trade-start')}
        onFinishLater={go('tab-ready-to-publish')}
        back={{ label: t('profile.build.backToStep', { step: t('profile.step.availability.title') }), onPress: go('availability-filled') }}
      />
    );
  }
  const profile = view as typeof state.view;
  return (
    <ProfileScreen
      view={profile}
      tabs={tabs}
      offline={offline}
      savedAt={offline ? '2026-11-30T07:40:00Z' : undefined}
      onBuild={go('about-start')}
      onEdit={(step) => router.setParams({ state: step === 'about' ? 'about-filled' : step === 'trade' ? 'trade-chosen' : 'availability-filled' })}
      onPublish={go('tab-published')}
      onUnpublish={go('tab-ready-to-publish')}
      onAvailableNow={go('tab-published')}
      onBusyOpen={go('tab-choosing-day')}
      onBusyDay={(day) => profile.status === 'ready' && setView({ ...profile, busyDraft: { day } })}
      onBusySave={go('tab-busy')}
      onBusyCancel={go('tab-published')}
      onAccount={() => router.push('/__states')}
      onRetry={go('tab-published')}
    />
  );
}
