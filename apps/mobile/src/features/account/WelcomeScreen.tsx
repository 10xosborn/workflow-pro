import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { Banner } from '@/components/Banner';
import { TextLink } from '@/components/Button';
import { ChoiceBlock } from '@/components/ChoiceBlock';
import { Text } from '@/components/Text';
import { spacing } from '@/theme/tokens';

import type { AppRole } from './account';
import { SignInFrame } from './SignInFrame';

export type WelcomeScreenProps = {
  role: AppRole | null;
  /** Set right after this phone deleted an account. */
  accountDeleted?: boolean;
  offline?: boolean;
  onChoose: (role: AppRole) => void;
  onContinue: () => void;
  onSignIn: () => void;
};

/**
 * The first screen (P1 sign-in): the mark, the slogan, and the choice of role. Each choice says
 * what WorkFlow Pro does for that side today, nothing more (SUPER_PROMPT 2.2: no invented claims).
 */
export function WelcomeScreen({ role, accountDeleted = false, offline, onChoose, onContinue, onSignIn }: WelcomeScreenProps) {
  const { t } = useTranslation();
  const continueLabel =
    role === 'worker' ? t('welcome.continueWorker') : role === 'employer' ? t('welcome.continueEmployer') : t('welcome.continue');
  return (
    <SignInFrame
      mark
      title={t('app.name')}
      offline={offline}
      action={{ label: continueLabel, onPress: onContinue, disabled: role === null }}
    >
      {accountDeleted ? <Banner message={t('deleteAccount.done')} /> : null}
      <Text variant="body">{t('welcome.slogan')}</Text>
      <View style={styles.choice}>
        <Text variant="body-strong" role="heading">
          {t('welcome.question')}
        </Text>
        <View role="radiogroup" style={styles.options}>
          <ChoiceBlock
            icon="hard-hat"
            title={t('welcome.worker.title')}
            detail={t('welcome.worker.detail')}
            selected={role === 'worker'}
            onPress={() => onChoose('worker')}
          />
          <ChoiceBlock
            icon="briefcase"
            title={t('welcome.employer.title')}
            detail={t('welcome.employer.detail')}
            selected={role === 'employer'}
            onPress={() => onChoose('employer')}
          />
        </View>
      </View>
      <TextLink label={t('welcome.signIn')} onPress={onSignIn} />
    </SignInFrame>
  );
}

const styles = StyleSheet.create({
  choice: { gap: spacing.md },
  options: { gap: spacing.md },
});
