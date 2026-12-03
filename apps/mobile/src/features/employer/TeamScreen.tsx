import { formatGhanaDay, formatGhanaPhone } from '@workflow-pro/shared';
import { useTranslation } from 'react-i18next';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Banner } from '@/components/Banner';
import { Block } from '@/components/Block';
import { Button, TextLink } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { EmptyState } from '@/components/EmptyState';
import { FormError } from '@/components/FormError';
import { Input } from '@/components/Input';
import { RowSkeleton } from '@/components/RowSkeleton';
import { ScreenTitle } from '@/components/ScreenTitle';
import { Section } from '@/components/Section';
import { Text } from '@/components/Text';
import { colors, spacing } from '@/theme/tokens';

import type { OrgRole, OrgType } from './employer';
import { canChange, canManageTeam, canResend, inviteRoles, rolesToGive, type InviteProblems, type InviteValues, type TeamInvite, type TeamMember } from './team';

export type TeamView =
  | { status: 'loading' }
  | { status: 'error' }
  | {
      status: 'ready';
      orgType: OrgType;
      myRole: OrgRole;
      meId: string;
      members: TeamMember[];
      invites: TeamInvite[];
      invite: InviteValues;
      inviteProblems: InviteProblems;
      sending: boolean;
      /** The member or invite an action is running on. */
      busy: string | null;
      /** The member whose role is being chosen. */
      changing: string | null;
      /** The member waiting for the removal to be confirmed. */
      removing: string | null;
      /** When the screen was drawn, for an invite's "send it again". */
      now: Date;
      /** What went wrong, as its line. */
      error?: string;
    };

export type TeamScreenProps = {
  view: TeamView;
  offline?: boolean;
  onRetry: () => void;
  onBack: () => void;
  onInviteChange: (values: InviteValues) => void;
  onSendInvite: () => void;
  onResend: (id: string) => void;
  onWithdraw: (id: string) => void;
  onStartChange: (profileId: string | null) => void;
  onSetRole: (profileId: string, role: OrgRole) => void;
  onStartRemove: (profileId: string | null) => void;
  onRemove: (profileId: string) => void;
};

/**
 * The employer's team (SUPER_PROMPT 5.3, step 4; combined slice 1): who's on it and in what role, the
 * invites waiting, and inviting someone by phone or email. The owner and admins change it, within the
 * database's rules; a hiring manager reads it; anyone but the owner may leave.
 */
export function TeamScreen(props: TeamScreenProps) {
  const { view, offline = false, onRetry, onBack } = props;
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top }]} keyboardShouldPersistTaps="handled">
        <ScreenTitle context={t('employer.profile.context')} title={t('employer.team.title')} back={{ label: t('employer.back'), onPress: onBack }} inPaddedContent />
        {offline ? <Banner message={t('failure.needsSignal')} testID="team-offline" /> : null}
        {view.status === 'loading' ? (
          <RowSkeleton rows={4} accessibilityLabel={t('employer.team.loading')} />
        ) : view.status === 'error' ? (
          <EmptyState message={t('employer.team.loadFailed')} action={{ label: t('state.retry'), onPress: onRetry }} />
        ) : (
          <Ready {...props} view={view} offline={offline} />
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Ready({ view, offline, onInviteChange, onSendInvite, onResend, onWithdraw, onStartChange, onSetRole, onStartRemove, onRemove }: TeamScreenProps & { view: Extract<TeamView, { status: 'ready' }>; offline: boolean }) {
  const { t } = useTranslation();
  const manages = canManageTeam(view.myRole);
  const roleLine = (role: OrgRole) => t(`employer.role.${role}`);
  const { invite, inviteProblems: problems } = view;
  return (
    <>
      <Section title={t('employer.team.members')}>
        <View style={styles.rows}>
          {view.members.map((member) => {
            const you = member.profileId === view.meId;
            const name = member.name ?? t('employer.team.noName');
            return (
              <Block key={member.profileId} testID={`team-member-${member.profileId}`}>
                <View style={styles.row}>
                  <Text variant="body-strong">{you ? t('employer.team.you', { name }) : name}</Text>
                  <Text variant="body" color="ink-secondary">
                    {roleLine(member.role)}
                  </Text>
                </View>
                {view.changing === member.profileId ? (
                  <View style={styles.choose}>
                    <Text variant="label">{t('employer.team.chooseRole', { name })}</Text>
                    <View role="radiogroup" style={styles.chips}>
                      {rolesToGive(view.myRole, view.orgType).map((role) => (
                        <Chip
                          key={role}
                          label={roleLine(role)}
                          selected={member.role === role}
                          onPress={() => (role === member.role ? onStartChange(null) : onSetRole(member.profileId, role))}
                          testID={`team-role-${member.profileId}-${role}`}
                        />
                      ))}
                    </View>
                    <TextLink label={t('employer.team.keepRole')} onPress={() => onStartChange(null)} />
                  </View>
                ) : view.removing === member.profileId ? (
                  <View style={styles.choose}>
                    <Text variant="body">{you ? t('employer.team.leaveConfirm') : t('employer.team.removeConfirm', { name })}</Text>
                    <Button
                      kind="destructive"
                      size="small"
                      label={you ? t('employer.team.leave') : t('employer.team.remove')}
                      onPress={() => onRemove(member.profileId)}
                      loading={view.busy === member.profileId}
                      disabled={offline}
                      testID={`team-remove-confirm-${member.profileId}`}
                    />
                    <TextLink label={you ? t('employer.team.stay') : t('employer.team.keepThem')} onPress={() => onStartRemove(null)} />
                  </View>
                ) : (
                  <View style={styles.links}>
                    {!you && canChange(view.myRole, member.role) ? (
                      <>
                        {/* Short labels keep both on one row; a screen reader hears whose (/design-review, FINDING-003). */}
                        <TextLink
                          label={t('employer.team.changeRole')}
                          accessibilityLabel={t('employer.team.changeRoleOf', { name })}
                          onPress={() => onStartChange(member.profileId)}
                          testID={`team-change-${member.profileId}`}
                        />
                        <TextLink
                          label={t('employer.team.removeLink')}
                          accessibilityLabel={t('employer.team.removeLinkOf', { name })}
                          onPress={() => onStartRemove(member.profileId)}
                          testID={`team-remove-${member.profileId}`}
                        />
                      </>
                    ) : null}
                    {you && member.role !== 'owner' ? <TextLink label={t('employer.team.leaveLink')} onPress={() => onStartRemove(member.profileId)} testID="team-leave" /> : null}
                  </View>
                )}
              </Block>
            );
          })}
        </View>
      </Section>

      {manages && view.invites.length > 0 ? (
        <Section title={t('employer.team.invites')}>
          <View style={styles.rows}>
            {view.invites.map((item) => (
              <Block key={item.id} testID={`team-invite-${item.id}`}>
                <View style={styles.row}>
                  <Text variant="body-strong">{item.phone ? formatGhanaPhone(item.phone) : (item.email ?? '')}</Text>
                  <Text variant="body" color="ink-secondary">
                    {t('employer.team.inviteLine', { role: roleLine(item.role), sent: formatGhanaDay(new Date(item.sentAt)), ends: formatGhanaDay(new Date(item.expiresAt)) })}
                  </Text>
                </View>
                <View style={styles.links}>
                  {canResend(item, view.now) ? (
                    <TextLink label={t('employer.team.resend')} onPress={() => onResend(item.id)} testID={`team-resend-${item.id}`} />
                  ) : (
                    <Text variant="caption" color="ink-secondary">
                      {t('employer.team.resendLater')}
                    </Text>
                  )}
                  <TextLink label={t('employer.team.withdraw')} onPress={() => onWithdraw(item.id)} testID={`team-withdraw-${item.id}`} />
                </View>
              </Block>
            ))}
          </View>
        </Section>
      ) : null}

      {manages ? (
        <Section title={t('employer.team.inviteHeading')}>
          <Block>
            <View style={styles.fields}>
              <View role="radiogroup" style={styles.chips}>
                <Chip label={t('employer.team.byPhone')} selected={invite.kind === 'phone'} onPress={() => onInviteChange({ ...invite, kind: 'phone' })} testID="team-invite-by-phone" />
                <Chip label={t('employer.team.byEmail')} selected={invite.kind === 'email'} onPress={() => onInviteChange({ ...invite, kind: 'email' })} testID="team-invite-by-email" />
              </View>
              {invite.kind === 'phone' ? (
                <Input
                  label={t('employer.team.phone')}
                  value={invite.phone}
                  onChangeText={(phone) => onInviteChange({ ...invite, phone })}
                  error={problems.phone && t(`employer.team.problem.phone.${problems.phone}`)}
                  keyboardType="phone-pad"
                  autoComplete="tel"
                  testID="team-invite-phone"
                />
              ) : (
                <Input
                  label={t('employer.team.email')}
                  value={invite.email}
                  onChangeText={(email) => onInviteChange({ ...invite, email })}
                  error={problems.email && t('employer.team.problem.email.invalid')}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoComplete="email"
                  testID="team-invite-email"
                />
              )}
              <View style={styles.choose}>
                <Text variant="label">{t('employer.team.role')}</Text>
                <View role="radiogroup" style={styles.rows}>
                  {inviteRoles(view.orgType).map((role) => (
                    <View key={role} style={styles.roleChoice}>
                      <Chip label={roleLine(role)} selected={invite.role === role} onPress={() => onInviteChange({ ...invite, role })} testID={`team-invite-role-${role}`} />
                      <Text variant="caption" color="ink-secondary" style={styles.grow}>
                        {t(`employer.roleDetail.${role}`)}
                      </Text>
                    </View>
                  ))}
                </View>
                {problems.role ? <FormError message={t('employer.team.problem.role.none')} /> : null}
              </View>
              <Text variant="body" color="ink-secondary">
                {t('employer.team.inviteHint')}
              </Text>
              <Button label={t('employer.team.send')} onPress={onSendInvite} loading={view.sending} disabled={offline} testID="team-invite-send" />
            </View>
          </Block>
        </Section>
      ) : null}

      {view.error ? <FormError message={view.error} testID="team-error" /> : null}
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.page },
  content: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xl, gap: spacing.lg },
  rows: { gap: spacing.md },
  row: { gap: spacing.xs },
  fields: { gap: spacing.lg },
  choose: { gap: spacing.sm, marginTop: spacing.md },
  links: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.lg, marginTop: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  roleChoice: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  grow: { flex: 1 },
});
