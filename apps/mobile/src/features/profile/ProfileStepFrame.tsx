import { createContext, useContext, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Banner } from '@/components/Banner';
import { ScreenTitle } from '@/components/ScreenTitle';
import { Slab } from '@/components/Slab';
import { colors, spacing } from '@/theme/tokens';

import { stepNumber, stepsFor, type BuildStep } from './worker-profile';

/**
 * The steps the worker is going through, for "Step 2 of 5": the build route gives five while ID
 * uploads are open (slice 1.3), and every other screen sees the four.
 */
export const StepsContext = createContext<readonly BuildStep[]>(stepsFor(false));

export type StepAction = { label: string; onPress: () => void; loading?: boolean; disabled?: boolean };

export type ProfileStepFrameProps = {
  step: BuildStep;
  /** Building the profile counts the steps; editing one section from the Profile tab doesn't. */
  mode: 'build' | 'edit';
  offline: boolean;
  /**
   * The step's one orange action in the slab. The verify step leaves it out until a document is
   * added, so adding the ID is the orange button there (/design-review, FINDING-001).
   */
  action?: StepAction;
  /** The slab's one fact, such as what publishing just did (DESIGN.md, Layout: the fact row). */
  fact?: string;
  back: { label: string; onPress: () => void };
  children: ReactNode;
  testID?: string;
};

/**
 * Each step of building the profile (slice 1.2, step 4): "Step 1 of 4" above its title, a way back,
 * and its one action in the slab, which needs signal: what the worker typed stays on the screen.
 */
export function ProfileStepFrame({ step, mode, offline, action, fact, back, children, testID }: ProfileStepFrameProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const steps = useContext(StepsContext);
  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined} testID={testID}>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top }]} keyboardShouldPersistTaps="handled">
        {/* The title pads itself like the content, so it stands out of the content's padding: one left edge (/design-review, FINDING-002). */}
        <View style={styles.title}>
          <ScreenTitle
            context={mode === 'build' ? t('profile.build.stepOf', { step: stepNumber(step, steps), total: steps.length }) : t('profile.context')}
            title={t(`profile.step.${step}.title`)}
            back={back}
          />
        </View>
        {offline ? <Banner message={t('state.needsSignal')} testID="profile-step-offline" /> : null}
        {children}
      </ScrollView>
      {/* Offline, the banner says why and the button keeps its own words, switched off (/design-review, FINDING-007). */}
      <Slab fact={fact} action={action && offline ? { label: action.label, onPress: () => {}, disabled: true } : action} />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.page },
  content: { paddingHorizontal: spacing.lg, paddingBottom: spacing['2xl'], gap: spacing.lg },
  title: { marginHorizontal: -spacing.lg },
});
