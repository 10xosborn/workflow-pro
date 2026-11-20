import { useTranslation } from 'react-i18next';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Banner } from '@/components/Banner';
import { Button } from '@/components/Button';
import { FormError } from '@/components/FormError';
import { Input } from '@/components/Input';
import { ScreenTitle } from '@/components/ScreenTitle';
import { Slab } from '@/components/Slab';
import type { TabItem } from '@/components/TabBar';
import { Text } from '@/components/Text';
import { colors, spacing } from '@/theme/tokens';

import type { ConfirmWorkView } from './my-work';
import { TermsBlock } from './TermsBlock';

export type ConfirmWorkScreenProps = {
  view: ConfirmWorkView;
  tabs: TabItem[];
  offline?: boolean;
  onConfirm: () => void;
  onSomethingWrong: () => void;
  onReasonChange: (reason: string) => void;
  onSend: () => void;
  onKeep: () => void;
};

type StepProps<Step extends ConfirmWorkView['step']> = Omit<ConfirmWorkScreenProps, 'view'> & { view: Extract<ConfirmWorkView, { step: Step }> };

/**
 * "Confirm your work" (P2 build sheet, step 4): the terms WorkFlow Pro's admin recorded, which the
 * crew member agreed with the client off the app. Confirming starts the contract; "Something's not
 * right" sends a note that reaches WorkFlow Pro as an ops issue.
 */
export function ConfirmWorkScreen({ view, ...props }: ConfirmWorkScreenProps) {
  return view.step === 'terms' ? <Terms view={view} {...props} /> : <Reason view={view} {...props} />;
}

function Terms({ view, tabs, offline = false, onConfirm, onSomethingWrong }: StepProps<'terms'>) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { invite } = view;
  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top }]}>
        <ScreenTitle context={t('work.context')} title={t('work.confirm.title')} />
        <View style={styles.body}>
          {offline ? <Banner message={t('failure.needsSignal')} testID="confirm-offline" /> : null}
          <Text variant="body">{t('work.confirm.intro')}</Text>
          <TermsBlock terms={invite} withProject />
          <Banner message={t('work.confirm.paidOutside')} testID="confirm-paid-outside" />
          <Text variant="body" color="ink-secondary">
            {t('work.confirm.notContract')}
          </Text>
          {view.error ? <FormError message={view.error} testID="confirm-error" /> : null}
          {/* The quiet way out is a secondary button; "Confirm" is the slab's one orange action. */}
          <Button label={t('work.confirm.somethingWrong')} onPress={onSomethingWrong} disabled={view.confirming} testID="confirm-something-wrong" />
        </View>
      </ScrollView>
      <Slab
        fact={invite.clientName === null ? t('work.confirm.factNoName') : t('work.confirm.fact', { client: invite.clientName })}
        action={{ label: t('work.confirm.confirm'), onPress: onConfirm, loading: view.confirming, disabled: offline, testID: 'confirm-work' }}
        tabs={tabs}
      />
    </View>
  );
}

function Reason({ view, offline = false, onReasonChange, onSend, onKeep }: StepProps<'reason'>) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  // The slab rides above the keyboard, so "Send your note" stays in reach while typing.
  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top }]} keyboardShouldPersistTaps="handled">
        <ScreenTitle context={t('work.confirm.title')} title={t('work.confirm.somethingWrong')} back={{ label: t('work.confirm.keep'), onPress: onKeep }} />
        <View style={styles.body}>
          {offline ? <Banner message={t('failure.needsSignal')} testID="confirm-reason-offline" /> : null}
          {/* Who reads the note is said before it's written: only WorkFlow Pro does. */}
          <Text variant="body">{t('work.confirm.reasonHint')}</Text>
          <Input
            label={t('work.confirm.reasonLabel')}
            value={view.reason}
            onChangeText={onReasonChange}
            error={view.problem && t(view.problem === 'empty' ? 'work.confirm.reasonEmpty' : 'work.confirm.reasonLong')}
            autoCapitalize="sentences"
            multiline
            testID="confirm-reason"
          />
          {view.error ? <FormError message={view.error} testID="confirm-reason-error" /> : null}
        </View>
      </ScrollView>
      {/* A secondary flow, like a pushed screen: the slab without tabs. */}
      <Slab action={{ label: t('work.confirm.send'), onPress: onSend, loading: view.sending, disabled: offline, testID: 'confirm-send' }} />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.page },
  content: { paddingBottom: spacing.xl },
  body: { paddingHorizontal: spacing.lg, gap: spacing.lg },
});
