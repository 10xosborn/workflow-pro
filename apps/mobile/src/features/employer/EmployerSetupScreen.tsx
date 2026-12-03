import { useTranslation } from 'react-i18next';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Banner } from '@/components/Banner';
import { ChoiceBlock } from '@/components/ChoiceBlock';
import { FormError } from '@/components/FormError';
import { Input } from '@/components/Input';
import { ScreenTitle } from '@/components/ScreenTitle';
import { Section } from '@/components/Section';
import { Slab } from '@/components/Slab';
import { Text } from '@/components/Text';
import { colors, spacing } from '@/theme/tokens';

import type { OrgType } from './employer';

/** What can be wrong with a company's name before it's sent (the server's company_name_invalid). */
export type CompanyNameProblem = 'empty' | 'long' | 'control';

export type EmployerSetupView = {
  type: OrgType | null;
  name: string;
  nameProblem?: CompanyNameProblem;
  saving: boolean;
  /** What went wrong saving, as its line. */
  error?: string;
};

export type EmployerSetupScreenProps = {
  view: EmployerSetupView;
  offline?: boolean;
  onChooseType: (type: OrgType) => void;
  onChangeName: (name: string) => void;
  onSave: () => void;
  onBack: () => void;
};

/**
 * The first step of employer setup (SUPER_PROMPT 5.3, step 1; combined slice 1): hiring as a company,
 * with its registered name, or as an individual, the person themselves. The next steps (the profile,
 * then verification) follow, and each can be finished later from Account.
 */
export function EmployerSetupScreen({ view, offline = false, onChooseType, onChangeName, onSave, onBack }: EmployerSetupScreenProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top }]} keyboardShouldPersistTaps="handled">
        <ScreenTitle context={t('employer.setup.context')} title={t('employer.setup.title')} back={{ label: t('employer.back'), onPress: onBack }} inPaddedContent />
        {offline ? <Banner message={t('failure.needsSignal')} testID="employer-setup-offline" /> : null}
        <View role="radiogroup" style={styles.options}>
          <ChoiceBlock
            icon="buildings"
            title={t('employer.setup.company')}
            detail={t('employer.setup.companyDetail')}
            selected={view.type === 'company'}
            onPress={() => onChooseType('company')}
            testID="employer-setup-company"
          />
          <ChoiceBlock
            icon="user-circle"
            title={t('employer.setup.individual')}
            detail={t('employer.setup.individualDetail')}
            selected={view.type === 'individual'}
            onPress={() => onChooseType('individual')}
            testID="employer-setup-individual"
          />
        </View>
        {view.type === 'company' ? (
          <Section title={t('employer.setup.nameHeading')}>
            <View style={styles.fields}>
              <Input
                label={t('employer.setup.name')}
                value={view.name}
                onChangeText={onChangeName}
                error={view.nameProblem && t(`employer.problem.name.${view.nameProblem}`)}
                autoCapitalize="words"
                testID="employer-setup-name"
              />
              <Text variant="body" color="ink-secondary">
                {t('employer.setup.nameHint')}
              </Text>
            </View>
          </Section>
        ) : null}
        {view.error ? <FormError message={view.error} testID="employer-setup-error" /> : null}
      </ScrollView>
      <Slab
        action={{
          label: t('employer.setup.continue'),
          onPress: onSave,
          loading: view.saving,
          disabled: offline || view.type === null,
          testID: 'employer-setup-continue',
        }}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.page },
  content: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xl, gap: spacing.lg },
  options: { gap: spacing.md },
  fields: { gap: spacing.sm },
});
