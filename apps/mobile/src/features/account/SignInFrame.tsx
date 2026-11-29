import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Banner } from '@/components/Banner';
import { BondMark } from '@/components/BondMark';
import { ScreenTitle, type ScreenTitleProps } from '@/components/ScreenTitle';
import { Slab, type SlabProps } from '@/components/Slab';
import { colors, spacing } from '@/theme/tokens';

export type SignInFrameProps = {
  title: string;
  context?: string;
  back?: ScreenTitleProps['back'];
  /** The Bond mark above the title, on the first screen. */
  mark?: boolean;
  /** Without signal, a banner says signing in needs it. */
  offline?: boolean;
  /** The screen's one orange action, in the slab. */
  action?: SlabProps['action'];
  children: ReactNode;
};

/**
 * The frame of the sign-in and setup screens: the title area, the content on the page colour, and
 * the slab with the one action under the thumb. The slab rides above the keyboard.
 */
export function SignInFrame({ title, context, back, mark = false, offline = false, action, children }: SignInFrameProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top }]} keyboardShouldPersistTaps="handled">
        {mark ? (
          <View style={styles.mark}>
            <BondMark size={72} />
          </View>
        ) : null}
        <ScreenTitle context={context} title={title} back={back} />
        <View style={styles.body}>
          {offline ? <Banner message={t('signIn.offline')} /> : null}
          {children}
        </View>
      </ScrollView>
      {action ? <Slab action={action} /> : null}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.page },
  content: { paddingBottom: spacing.xl },
  mark: { paddingHorizontal: spacing.lg, paddingTop: spacing.xl },
  body: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, gap: spacing.xl },
});
