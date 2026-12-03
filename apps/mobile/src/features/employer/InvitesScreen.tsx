import { formatGhanaDay } from '@workflow-pro/shared';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Banner } from '@/components/Banner';
import { Button, TextLink } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { FormError } from '@/components/FormError';
import { RowSkeleton } from '@/components/RowSkeleton';
import { ScreenTitle } from '@/components/ScreenTitle';
import { Text } from '@/components/Text';
import { colors, spacing } from '@/theme/tokens';

import type { OrgRole, OrgType } from './employer';
import { EmployerCardView } from './EmployerCardView';

/** An invite to someone's team, as my_org_invites gives it: the organisation's card, the role, who sent it. */
export type MyInvite = {
  id: string;
  orgId: string;
  orgType: OrgType;
  orgName: string | null;
  logoUri?: string;
  verified: boolean;
  role: OrgRole;
  invitedBy: string | null;
  expiresAt: string;
};

export type InvitesView =
  | { status: 'loading' }
  | { status: 'error' }
  | {
      status: 'ready';
      invites: MyInvite[];
      /** The invite an answer is going to. */
      busy: string | null;
      error?: string;
    };

export type InvitesScreenProps = {
  view: InvitesView;
  offline?: boolean;
  onRetry: () => void;
  onAccept: (id: string) => void;
  onDecline: (id: string) => void;
  onDone: () => void;
};

/**
 * Invites to a team waiting for this person (combined slice 1, step 5): each with the organisation's
 * card, who sent it and the role, to join or decline. Shown once after sign-in, and from Account.
 */
export function InvitesScreen({ view, offline = false, onRetry, onAccept, onDecline, onDone }: InvitesScreenProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  return (
    <ScrollView style={styles.screen} contentContainerStyle={[styles.content, { paddingTop: insets.top }]}>
      <ScreenTitle context={t('employer.invites.context')} title={t('employer.invites.title')} back={{ label: t('employer.invites.later'), onPress: onDone }} inPaddedContent />
      {offline ? <Banner message={t('failure.needsSignal')} testID="invites-offline" /> : null}
      {view.status === 'loading' ? (
        <RowSkeleton rows={3} accessibilityLabel={t('employer.invites.loading')} />
      ) : view.status === 'error' ? (
        <EmptyState message={t('employer.invites.loadFailed')} action={{ label: t('state.retry'), onPress: onRetry }} />
      ) : view.invites.length === 0 ? (
        <EmptyState message={t('employer.invites.none')} action={{ label: t('employer.invites.done'), onPress: onDone }} />
      ) : (
        <View style={styles.list}>
          {view.invites.map((invite) => {
            // The role mid-sentence, in lower case with its article (/design-review, FINDING-005).
            const role = t(`employer.roleInSentence.${invite.role}`);
            return (
              <View key={invite.id} style={styles.invite} testID={`invite-${invite.id}`}>
                <EmployerCardView
                  card={{ orgId: invite.orgId, type: invite.orgType, name: invite.orgName, logoUri: invite.logoUri, verified: invite.verified, areaLabel: null }}
                />
                <Text variant="body-strong">{invite.invitedBy ? t('employer.invites.line', { who: invite.invitedBy, role }) : t('employer.invites.lineNoName', { role })}</Text>
                {invite.role !== 'owner' ? (
                  <Text variant="body" color="ink-secondary">
                    {t(`employer.roleDetail.${invite.role}`)}
                  </Text>
                ) : null}
                <Text variant="caption" color="ink-secondary">
                  {t('employer.invites.ends', { day: formatGhanaDay(new Date(invite.expiresAt)) })}
                </Text>
                <View style={styles.actions}>
                  {/* One invite: joining is the screen's one action, so it's the orange one (/design-review, FINDING-004). */}
                  <Button
                    kind={view.invites.length === 1 ? 'primary' : 'secondary'}
                    label={t('employer.invites.accept')}
                    onPress={() => onAccept(invite.id)}
                    loading={view.busy === invite.id}
                    disabled={offline}
                    testID={`invite-accept-${invite.id}`}
                  />
                  <TextLink label={t('employer.invites.decline')} onPress={() => onDecline(invite.id)} testID={`invite-decline-${invite.id}`} />
                </View>
              </View>
            );
          })}
          {view.error ? <FormError message={view.error} testID="invites-error" /> : null}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.page },
  content: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xl, gap: spacing.lg },
  list: { gap: spacing.xl },
  invite: { gap: spacing.sm },
  actions: { gap: spacing.md, marginTop: spacing.sm },
});
