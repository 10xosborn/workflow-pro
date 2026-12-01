import { formatGhanaPhone } from '@workflow-pro/shared';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { Block } from '@/components/Block';
import { Button, TextLink } from '@/components/Button';
import { FormError } from '@/components/FormError';
import { Input } from '@/components/Input';
import { OTPInput } from '@/components/OTPInput';
import { Portrait } from '@/components/Portrait';
import { Section } from '@/components/Section';
import { StatusPill } from '@/components/StatusPill';
import { Text } from '@/components/Text';
import { spacing } from '@/theme/tokens';

import { AreaField, type PlaceResults } from './AreaField';
import { ProfileStepFrame, type StepAction } from './ProfileStepFrame';
import type { AboutProblems, AboutValues, PlaceRef } from './worker-profile';


export type AboutStepView = {
  mode: 'build' | 'edit';
  values: AboutValues;
  /** Shown once the worker has tried to go on. */
  problems: AboutProblems;
  /** The number verified at sign-in. */
  phone: string | null;
  placeQuery: string;
  placeResults: PlaceResults;
  /** The portrait as it shows now: the saved one, a new one picked, or none. */
  portraitUri?: string;
  /** The phone said no to the camera, or the photo couldn't be read. */
  portraitProblem?: 'denied' | 'failed';
  /** After saving a new email: the code Auth sent, being entered. */
  emailCode?: { email: string; code: string; confirming: boolean; error?: string };
  saving: boolean;
  error?: string;
};

export type AboutStepScreenProps = {
  view: AboutStepView;
  offline: boolean;
  onChange: (values: AboutValues) => void;
  onPlaceQuery: (query: string) => void;
  onTakePortrait: () => void;
  onChoosePortrait: () => void;
  onRemovePortrait: () => void;
  /** Opens the phone's settings, where the camera can be allowed. */
  onOpenSettings?: () => void;
  onCodeChange: (code: string) => void;
  onConfirmEmail: () => void;
  onSkipEmail: () => void;
  onSave: () => void;
  /** Back to the profile, or to the step before. */
  back: { label: string; onPress: () => void };
};

/**
 * Step 1, About you (slice 1.2, step 4): the number verified at sign-in, the name, an optional email
 * (Auth confirms it with a code, as email sign-in does), the area, and an optional portrait from
 * the camera or the photos, cut to 3:4.
 */
export function AboutStepScreen({
  view,
  offline,
  onChange,
  onPlaceQuery,
  onTakePortrait,
  onChoosePortrait,
  onRemovePortrait,
  onOpenSettings,
  onCodeChange,
  onConfirmEmail,
  onSkipEmail,
  onSave,
  back,
}: AboutStepScreenProps) {
  const { t } = useTranslation();
  const { values, problems } = view;
  const set = (patch: Partial<AboutValues>) => onChange({ ...values, ...patch });
  const code = view.emailCode;
  const action: StepAction = code
    ? { label: t('profile.about.confirmEmail'), onPress: onConfirmEmail, loading: code.confirming, disabled: code.code.length < 6 }
    : { label: t(view.mode === 'build' ? 'profile.build.saveAndGoOn' : 'profile.build.save'), onPress: onSave, loading: view.saving };
  const nameLine = problems.name ? t(`profile.about.problem.name.${problems.name}`) : undefined;
  const emailLine = problems.email ? t(problems.email === 'removal' ? 'profile.about.problem.emailRemoval' : 'profile.about.problem.emailInvalid') : undefined;
  const placeLine = problems.place ? t('profile.about.problem.place') : undefined;

  return (
    <ProfileStepFrame
      step="about"
      mode={view.mode}
      offline={offline}
      action={action}
      back={back}
      testID="profile-about"
    >
      {code ? (
        <Block testID="profile-email-code">
          <View style={styles.fields}>
            <Text variant="body">{t('profile.about.codeSent', { email: code.email })}</Text>
            <OTPInput label={t('profile.about.code')} value={code.code} onChangeText={onCodeChange} error={code.error} autoFocus testID="profile-email-otp" />
            <TextLink label={t('profile.about.skipEmail')} onPress={onSkipEmail} testID="profile-email-skip" />
          </View>
        </Block>
      ) : null}

      <Section title={t('profile.about.youHeading')}>
        <Block>
          <View style={styles.fields}>
            {view.phone ? (
              <View style={styles.phone}>
                <Text variant="label">{t('profile.about.phone')}</Text>
                <View style={styles.phoneRow}>
                  <Text variant="body-strong">{formatGhanaPhone(view.phone)}</Text>
                  <StatusPill tone="in-review" icon="check-circle" label={t('profile.about.verified')} />
                </View>
              </View>
            ) : null}
            <Input
              label={t('profile.about.name')}
              value={values.name}
              onChangeText={(name) => set({ name })}
              error={nameLine}
              autoComplete="name"
              testID="profile-name"
            />
            <View style={styles.field}>
              <Input
                label={t('profile.about.email')}
                value={values.email}
                onChangeText={(email) => set({ email })}
                error={emailLine}
                autoCapitalize="none"
                autoComplete="email"
                keyboardType="email-address"
                testID="profile-email"
              />
              <Text variant="body" color="ink-secondary">
                {t('profile.about.emailHint')}
              </Text>
            </View>
            <AreaField
              place={values.place}
              query={view.placeQuery}
              results={view.placeResults}
              error={placeLine}
              onQuery={onPlaceQuery}
              onChoose={(place: PlaceRef | null) => set({ place })}
            />
          </View>
        </Block>
      </Section>

      <Section title={t('profile.about.portraitHeading')}>
        <Block>
          <View style={styles.portrait}>
            <Portrait name={values.name.trim() || t('profile.card.noName')} photoUri={view.portraitUri} size="large" />
            <View style={styles.portraitWords}>
              <Text variant="body" color="ink-secondary">
                {t('profile.about.portraitHint')}
              </Text>
            </View>
          </View>
          <View style={styles.buttons}>
            <Button kind="secondary" size="small" label={t('profile.about.takePhoto')} onPress={onTakePortrait} testID="profile-portrait-camera" />
            <Button kind="secondary" size="small" label={t('profile.about.choosePhoto')} onPress={onChoosePortrait} testID="profile-portrait-photos" />
          </View>
          {view.portraitUri ? <TextLink label={t('profile.about.removePhoto')} onPress={onRemovePortrait} testID="profile-portrait-remove" /> : null}
          {view.portraitProblem ? <FormError message={t(`profile.about.portraitProblem.${view.portraitProblem}`)} /> : null}
          {/* A camera the phone refused comes with the way to allow it, as check-in's does (/design-review, FINDING-010). */}
          {view.portraitProblem === 'denied' && onOpenSettings ? (
            <TextLink label={t('profile.about.openSettings')} onPress={onOpenSettings} testID="profile-portrait-settings" />
          ) : null}
        </Block>
      </Section>

      {view.error ? <FormError message={view.error} testID="profile-about-error" /> : null}
    </ProfileStepFrame>
  );
}

const styles = StyleSheet.create({
  fields: { gap: spacing.lg },
  field: { gap: spacing.xs },
  phone: { gap: spacing.xs },
  phoneRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.md },
  portrait: { flexDirection: 'row', gap: spacing.lg, alignItems: 'center' },
  portraitWords: { flex: 1 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, paddingTop: spacing.md },
});
