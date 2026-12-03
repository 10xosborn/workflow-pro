import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Banner } from '@/components/Banner';
import { Block } from '@/components/Block';
import { CheckRow } from '@/components/CheckRow';
import { EmptyState } from '@/components/EmptyState';
import { FormError } from '@/components/FormError';
import { RowSkeleton } from '@/components/RowSkeleton';
import { ScreenTitle } from '@/components/ScreenTitle';
import { Section } from '@/components/Section';
import { Text } from '@/components/Text';
import { colors, spacing } from '@/theme/tokens';

import { isOn, type NoticeChannel, type NoticePref, type NoticeRow } from './notice-settings';

export type NoticeSettingsView =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; rows: NoticeRow[]; prefs: NoticePref[]; error?: string };

export type NoticeSettingsScreenProps = {
  view: NoticeSettingsView;
  offline?: boolean;
  onRetry: () => void;
  onBack: () => void;
  onToggle: (row: NoticeRow, channel: NoticeChannel, enabled: boolean) => void;
};

const groups = [
  { for: 'everyone', title: 'notices.about' },
  { for: 'worker', title: 'notices.work' },
  { for: 'employer', title: 'notices.hire' },
] as const;

/**
 * Which notices reach the person (combined slice 1, part 4; section 11): each kind of notice for
 * their roles, on this phone, and a team invite by email too. Sign-in codes and security notices
 * always come.
 */
export function NoticeSettingsScreen({ view, offline = false, onRetry, onBack, onToggle }: NoticeSettingsScreenProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  return (
    <ScrollView style={styles.screen} contentContainerStyle={[styles.content, { paddingTop: insets.top }]}>
      <ScreenTitle context={t('employer.invites.context')} title={t('notices.title')} back={{ label: t('employer.back'), onPress: onBack }} inPaddedContent />
      {offline ? <Banner message={t('failure.needsSignal')} testID="notices-offline" /> : null}
      {view.status === 'loading' ? (
        <RowSkeleton rows={5} accessibilityLabel={t('notices.loading')} />
      ) : view.status === 'error' ? (
        <EmptyState message={t('notices.loadFailed')} action={{ label: t('state.retry'), onPress: onRetry }} />
      ) : (
        <>
          <Text variant="body" color="ink-secondary">
            {t('notices.intro')}
          </Text>
          {groups.map((group) => {
            const rows = view.rows.filter((row) => row.for === group.for);
            if (rows.length === 0) return null;
            return (
              <Section key={group.for} title={t(group.title)}>
                <Block>
                  <View style={styles.rows}>
                    {rows.flatMap((row) =>
                      row.channels.map((channel) => {
                        const on = isOn(row, channel, view.prefs);
                        const toggle = () => {
                          if (!offline) onToggle(row, channel, !on);
                        };
                        // Only a team invite comes by email too: an option under its notice, not a second
                        // notice that reads like the first (/design-review, FINDING-006).
                        return channel === 'email' ? (
                          <View key={`${row.id}-${channel}`} style={styles.option}>
                            <CheckRow
                              label={t('notices.row.teamInviteEmailShort')}
                              accessibilityLabel={t('notices.row.teamInviteEmail')}
                              checked={on}
                              onPress={toggle}
                              testID={`notices-${row.id}-${channel}`}
                            />
                          </View>
                        ) : (
                          <CheckRow key={`${row.id}-${channel}`} label={t(`notices.row.${row.id}`)} checked={on} onPress={toggle} testID={`notices-${row.id}-${channel}`} />
                        );
                      }),
                    )}
                  </View>
                </Block>
              </Section>
            );
          })}
          {view.error ? <FormError message={view.error} testID="notices-error" /> : null}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.page },
  content: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xl, gap: spacing.lg },
  rows: { gap: spacing.sm },
  // Under its notice's statement: past the 24 box and its gap, as CheckRow lines up its link.
  option: { paddingLeft: 24 + spacing.md },
});
