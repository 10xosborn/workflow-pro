import { useQueryClient } from '@tanstack/react-query';
import { randomUUID } from 'expo-crypto';
import { Redirect, useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { failureKey } from '@/features/account/failures';
import type { OrgRole } from '@/features/employer/employer';
import {
  refreshMembership,
  useInviteMember,
  useMyEmployer,
  useRemoveMember,
  useResendInvite,
  useSetMemberRole,
  useTeam,
  useWithdrawInvite,
} from '@/features/employer/queries';
import { checkInvite, emptyInvite, type InviteProblems, type InviteValues } from '@/features/employer/team';
import { TeamScreen, type TeamView } from '@/features/employer/TeamScreen';
import { goBack } from '@/lib/back';
import { useSession } from '@/lib/session';
import { useOnline } from '@/lib/use-online';

export default function TeamRoute() {
  const session = useSession();
  // The guard opens the app only with a session.
  if (session.status !== 'signed_in') return null;
  return <Team userId={session.session.user.id} />;
}

function Team({ userId }: { userId: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const online = useOnline();
  const queryClient = useQueryClient();
  const employer = useMyEmployer(userId);
  const orgId = employer.data?.org.id ?? null;
  const team = useTeam(orgId);
  const invite = useInviteMember(orgId ?? '');
  const resend = useResendInvite(orgId ?? '');
  const withdraw = useWithdrawInvite(orgId ?? '');
  const setRole = useSetMemberRole(orgId ?? '');
  const remove = useRemoveMember(orgId ?? '');

  const [values, setValues] = useState<InviteValues>(emptyInvite);
  const [problems, setProblems] = useState<InviteProblems>({});
  // The invite's id, made with the form, so a retry after a lost answer is a replay.
  const [inviteId, setInviteId] = useState(() => randomUUID());
  const [changing, setChanging] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string>();

  // No organisation yet: the first step comes first.
  if (employer.data === null) return <Redirect href="/employer/setup" />;

  const run = async (row: string, work: () => Promise<unknown>) => {
    setBusy(row);
    setError(undefined);
    try {
      await work();
      return true;
    } catch (failure) {
      setError(t(failureKey(failure)));
      return false;
    } finally {
      setBusy(null);
    }
  };

  const sendInvite = async () => {
    if (invite.isPending) return;
    const checked = checkInvite(values);
    if (!checked.ok) {
      setProblems(checked.problems);
      return;
    }
    setError(undefined);
    try {
      await invite.mutateAsync({ id: inviteId, args: checked.args });
      setValues({ ...emptyInvite, kind: values.kind });
      setInviteId(randomUUID());
    } catch (failure) {
      setError(t(failureKey(failure)));
    }
  };

  let view: TeamView;
  if (employer.isPending || (orgId !== null && team.isPending)) view = { status: 'loading' };
  else if (employer.isError || team.isError || !employer.data || !team.data) view = { status: 'error' };
  else {
    view = {
      status: 'ready',
      orgType: employer.data.org.type,
      myRole: employer.data.role,
      meId: userId,
      members: team.data.members,
      invites: team.data.invites,
      invite: values,
      inviteProblems: problems,
      sending: invite.isPending,
      busy,
      changing,
      removing,
      now: new Date(),
      error,
    };
  }

  return (
    <TeamScreen
      view={view}
      offline={!online}
      onRetry={() => void (employer.isError ? employer.refetch() : team.refetch())}
      onBack={() => goBack(router)}
      onInviteChange={(next) => {
        setValues(next);
        setProblems({});
        setError(undefined);
      }}
      onSendInvite={() => void sendInvite()}
      onResend={(id) => void run(id, () => resend.mutateAsync(id))}
      onWithdraw={(id) => void run(id, () => withdraw.mutateAsync(id))}
      onStartChange={(profileId) => {
        setChanging(profileId);
        setRemoving(null);
      }}
      onSetRole={(profileId: string, role: OrgRole) =>
        void run(profileId, () => setRole.mutateAsync({ profileId, role })).then((done) => {
          if (done) setChanging(null);
        })
      }
      onStartRemove={(profileId) => {
        setRemoving(profileId);
        setChanging(null);
      }}
      onRemove={(profileId) =>
        void run(profileId, () => remove.mutateAsync(profileId)).then(async (done) => {
          if (!done) return;
          setRemoving(null);
          // Leaving the team ends this person's view of it, its projects included.
          if (profileId === userId) {
            await refreshMembership(queryClient, userId);
            router.replace('/account');
          }
        })
      }
    />
  );
}
