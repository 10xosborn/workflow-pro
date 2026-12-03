import { useTranslation } from 'react-i18next';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Banner } from '@/components/Banner';
import { Block } from '@/components/Block';
import { Button, TextLink } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { FormError } from '@/components/FormError';
import { Input } from '@/components/Input';
import { Logo } from '@/components/Logo';
import { ScreenTitle } from '@/components/ScreenTitle';
import { Section } from '@/components/Section';
import { Slab } from '@/components/Slab';
import { Text } from '@/components/Text';
import { AreaField, type PlaceResults } from '@/features/profile/AreaField';
import { colors, spacing } from '@/theme/tokens';

import { orgProjectTypes, orgSizes, type OrgType } from './employer';
import type { OrgProfileProblems, OrgProfileValues } from './employer-profile';

export type OrgProfileView = {
  /** In setup, saving moves on to verification; from Account, it goes back. */
  mode: 'setup' | 'edit';
  type: OrgType;
  values: OrgProfileValues;
  problems: OrgProfileProblems;
  /** A company's name and numbers can't change while its documents are checked, or once approved. */
  locked: 'pending' | 'approved' | null;
  placeQuery: string;
  placeResults: PlaceResults;
  saving: boolean;
  /** What went wrong saving, as its line. */
  error?: string;
  /**
   * A company's logo, set or removed at once rather than with Save: its public link, whether a change
   * is on its way, and what went wrong with the last one.
   */
  logo?: { uri?: string; busy: boolean; error?: string };
};

export type OrgProfileScreenProps = {
  view: OrgProfileView;
  offline?: boolean;
  onChange: (values: OrgProfileValues) => void;
  onPlaceQuery: (query: string) => void;
  onSave: () => void;
  onBack: () => void;
  onChooseLogo?: () => void;
  onRemoveLogo?: () => void;
};

/**
 * The employer's profile (SUPER_PROMPT 5.3, step 2; combined slice 1). A company: its name, line of
 * work, size, kinds of work, town and registered address, website, a few words, and its business
 * numbers, which only Kraphtsmen's check uses. An individual: their town and a few words; their name
 * is their profile's. Workers see the card's part (EmployerCardView), never the numbers.
 */
export function OrgProfileScreen({ view, offline = false, onChange, onPlaceQuery, onSave, onBack, onChooseLogo, onRemoveLogo }: OrgProfileScreenProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { values, problems } = view;
  const company = view.type === 'company';
  const set = (patch: Partial<OrgProfileValues>) => onChange({ ...values, ...patch });
  const toggleKind = (kind: (typeof orgProjectTypes)[number]) =>
    set({ projectTypes: values.projectTypes.includes(kind) ? values.projectTypes.filter((k) => k !== kind) : orgProjectTypes.filter((k) => k === kind || values.projectTypes.includes(k)) });
  const lockedLine = view.locked ? t(view.locked === 'pending' ? 'employer.profile.lockedPending' : 'employer.profile.lockedApproved') : null;

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top }]} keyboardShouldPersistTaps="handled">
        <ScreenTitle
          context={t('employer.profile.context')}
          title={t(company ? 'employer.profile.companyTitle' : 'employer.profile.individualTitle')}
          back={{ label: t('employer.back'), onPress: onBack }}
          inPaddedContent
        />
        {offline ? <Banner message={t('failure.needsSignal')} testID="employer-profile-offline" /> : null}

        {company && view.logo ? (
          <Section title={t('employer.profile.logoHeading')} testID="employer-profile-logo">
            <Block>
              <View style={styles.logo}>
                <Logo uri={view.logo.uri} size="large" />
                <View style={styles.logoActions}>
                  <Text variant="body" color="ink-secondary">
                    {t('employer.profile.logoHint')}
                  </Text>
                  {onChooseLogo ? (
                    <Button
                      kind="secondary"
                      size="small"
                      label={t(view.logo.uri ? 'employer.profile.logoChange' : 'employer.profile.logoChoose')}
                      onPress={onChooseLogo}
                      loading={view.logo.busy}
                      disabled={offline}
                      testID="employer-profile-logo-choose"
                    />
                  ) : null}
                  {/* A link can't be greyed out, so it goes while offline or a change is on its way. */}
                  {view.logo.uri && onRemoveLogo && !view.logo.busy && !offline ? (
                    <TextLink label={t('employer.profile.logoRemove')} onPress={onRemoveLogo} testID="employer-profile-logo-remove" />
                  ) : null}
                </View>
              </View>
              {view.logo.error ? <FormError message={view.logo.error} testID="employer-profile-logo-error" /> : null}
            </Block>
          </Section>
        ) : null}

        {company ? (
          <Section title={t('employer.profile.companyHeading')}>
            <Block>
              <View style={styles.fields}>
                <Input
                  label={t('employer.setup.name')}
                  value={values.name}
                  onChangeText={(name) => set({ name })}
                  error={problems.name && t(`employer.problem.name.${problems.name}`)}
                  editable={!view.locked}
                  testID="employer-profile-name"
                />
                <Input
                  label={t('employer.profile.industry')}
                  value={values.industry}
                  onChangeText={(industry) => set({ industry })}
                  error={problems.industry && t(`employer.problem.industry.${problems.industry}`)}
                  testID="employer-profile-industry"
                />
                <Text variant="body" color="ink-secondary">
                  {t('employer.profile.industryHint')}
                </Text>
                <View style={styles.group}>
                  <Text variant="label">{t('employer.profile.size')}</Text>
                  <View role="radiogroup" style={styles.chips}>
                    {orgSizes.map((size) => (
                      <Chip
                        key={size}
                        label={t(`employer.size.${size}`)}
                        selected={values.size === size}
                        onPress={() => set({ size: values.size === size ? null : size })}
                        testID={`employer-profile-size-${size}`}
                      />
                    ))}
                  </View>
                </View>
                <View style={styles.group}>
                  <Text variant="label">{t('employer.profile.kinds')}</Text>
                  <View style={styles.chips}>
                    {orgProjectTypes.map((kind) => (
                      <Chip
                        key={kind}
                        label={t(`employer.kind.${kind}`)}
                        selected={values.projectTypes.includes(kind)}
                        onPress={() => toggleKind(kind)}
                        testID={`employer-profile-kind-${kind}`}
                      />
                    ))}
                  </View>
                </View>
              </View>
            </Block>
          </Section>
        ) : null}

        <Section title={t('employer.profile.whereHeading')}>
          <Block>
            <View style={styles.fields}>
              <AreaField
                place={values.place}
                query={view.placeQuery}
                results={view.placeResults}
                onQuery={onPlaceQuery}
                onChoose={(place) => set({ place })}
                label={t('employer.profile.area')}
                hint={t('employer.profile.areaHint')}
                testID="employer-profile-area"
              />
              {company ? (
                <Input
                  label={t('employer.profile.address')}
                  value={values.addressText}
                  onChangeText={(addressText) => set({ addressText })}
                  error={problems.addressText && t(`employer.problem.addressText.${problems.addressText}`)}
                  testID="employer-profile-address"
                />
              ) : null}
            </View>
          </Block>
        </Section>

        <Section title={t('employer.profile.aboutHeading')}>
          <Block>
            <View style={styles.fields}>
              {company ? (
                <Input
                  label={t('employer.profile.website')}
                  value={values.website}
                  onChangeText={(website) => set({ website })}
                  error={problems.website && t(`employer.problem.website.${problems.website}`)}
                  autoCapitalize="none"
                  keyboardType="url"
                  testID="employer-profile-website"
                />
              ) : null}
              <Input
                label={t(company ? 'employer.profile.description' : 'employer.profile.descriptionIndividual')}
                value={values.description}
                onChangeText={(description) => set({ description })}
                error={problems.description && t(`employer.problem.description.${problems.description}`)}
                multiline
                testID="employer-profile-description"
              />
            </View>
          </Block>
        </Section>

        {company ? (
          <Section title={t('employer.profile.numbersHeading')}>
            <Block>
              <View style={styles.fields}>
                <Text variant="body" color="ink-secondary">
                  {lockedLine ?? t('employer.profile.numbersHint')}
                </Text>
                <Input
                  label={t('employer.profile.registration')}
                  value={values.registrationNumber}
                  onChangeText={(registrationNumber) => set({ registrationNumber })}
                  error={problems.registrationNumber && t(`employer.problem.registrationNumber.${problems.registrationNumber}`)}
                  autoCapitalize="characters"
                  editable={!view.locked}
                  testID="employer-profile-registration"
                />
                <Input
                  label={t('employer.profile.tin')}
                  value={values.tin}
                  onChangeText={(tin) => set({ tin })}
                  error={problems.tin && t(`employer.problem.tin.${problems.tin}`)}
                  autoCapitalize="characters"
                  editable={!view.locked}
                  testID="employer-profile-tin"
                />
              </View>
            </Block>
          </Section>
        ) : null}

        {view.error ? <FormError message={view.error} testID="employer-profile-error" /> : null}
      </ScrollView>
      <Slab
        action={{
          label: t(view.mode === 'setup' ? 'employer.profile.saveContinue' : 'employer.profile.save'),
          onPress: onSave,
          loading: view.saving,
          disabled: offline,
          testID: 'employer-profile-save',
        }}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.page },
  content: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xl, gap: spacing.lg },
  fields: { gap: spacing.lg },
  group: { gap: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  logo: { flexDirection: 'row', gap: spacing.lg, alignItems: 'flex-start' },
  logoActions: { flex: 1, gap: spacing.sm, alignItems: 'flex-start' },
});
