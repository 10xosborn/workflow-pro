import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { TabItem } from '@/components/TabBar';
import { failureKey, type FailureKey } from '@/features/account/failures';
import { ActiveContract } from '@/features/work/ActiveContract';
import { ConfirmWorkScreen } from '@/features/work/ConfirmWorkScreen';
import { checkReason, type ConfirmWorkView, type CrewInvite, type MyWorkView, type ReasonProblem } from '@/features/work/my-work';
import { MyWorkScreen } from '@/features/work/MyWorkScreen';
import { useConfirmInvite, useDeclineInvite, useMyCrewInvites, useMyWork } from '@/features/work/queries';
import { useSession } from '@/lib/session';
import { useMarkInteractive } from '@/lib/observe';
import { useRoleTabs } from '@/lib/tabs';
import { useOnline } from '@/lib/use-online';

export default function WorkRoute() {
  const session = useSession();
  // The guard opens the app only with a session.
  if (session.status !== 'signed_in') return null;
  return <Work userId={session.session.user.id} />;
}

/**
 * The worker's My work tab (P2 build sheet, step 4; PLAN.md section 14's landing): terms waiting
 * to be confirmed come first, one at a time; then one engagement opens on its contract, and
 * several, or none, on the list. Terms that ended while on screen leave it, and My work says why.
 */
function Work({ userId }: { userId: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const online = useOnline();
  const tabs = useRoleTabs('worker', 'my-work') ?? [];
  const invites = useMyCrewInvites(userId);
  const work = useMyWork(userId);
  // What the worker's last answer came to: the note went, or the terms had ended.
  const [notice, setNotice] = useState<'work.confirm.sent' | FailureKey>();
  const ended = (error: unknown) => setNotice(failureKey(error));
  // The answers belong to this screen, not the terms on it, so they finish even as the terms leave.
  const confirm = useConfirmInvite(userId, { onEnded: ended });
  const decline = useDeclineInvite(userId, { onSent: () => setNotice('work.confirm.sent'), onEnded: ended });
  const noticeLine = notice ? t(notice) : undefined;
  const savedAt = online ? undefined : new Date(work.dataUpdatedAt).toISOString();
  // A worker's app opens here, ready once their terms and work have loaded.
  useMarkInteractive(!invites.isPending && !work.isPending);

  const invite = invites.data?.[0];
  if (invite) {
    return (
      <ConfirmWork
        key={invite.id}
        invite={invite}
        tabs={tabs}
        offline={!online}
        confirming={confirm.isPending}
        sending={decline.isPending}
        // A refusal is shown only with the terms it answered.
        confirmError={confirm.isError && confirm.variables === invite.id ? t(failureKey(confirm.error)) : undefined}
        sendError={decline.isError && decline.variables.id === invite.id ? t(failureKey(decline.error)) : undefined}
        onConfirm={() => {
          setNotice(undefined);
          confirm.mutate(invite.id);
        }}
        onSend={(reason) => {
          setNotice(undefined);
          decline.mutate({ id: invite.id, reason });
        }}
      />
    );
  }

  if (invites.data && work.data?.length === 1) {
    return <ActiveContract engagement={work.data[0]} workUpdatedAt={work.dataUpdatedAt} tabs={tabs} notice={noticeLine} onRetryWork={() => void work.refetch()} />;
  }

  let view: MyWorkView;
  if (invites.data && work.data) view = { status: 'ready', engagements: work.data, now: new Date().toISOString(), offlineSince: savedAt };
  else if (invites.isError || work.isError) view = { status: 'error' };
  else view = { status: 'loading' };

  return (
    <MyWorkScreen
      view={view}
      tabs={tabs}
      offline={!online}
      notice={noticeLine}
      onRetry={() => {
        void invites.refetch();
        void work.refetch();
      }}
      onOpen={(id) => router.push({ pathname: '/work/[id]', params: { id } })}
    />
  );
}

type ConfirmWorkProps = {
  invite: CrewInvite;
  tabs: TabItem[];
  offline: boolean;
  confirming: boolean;
  sending: boolean;
  confirmError?: string;
  sendError?: string;
  onConfirm: () => void;
  onSend: (reason: string) => void;
};

/** One invite's terms and the worker's note about them; a new invite starts afresh. */
function ConfirmWork({ invite, tabs, offline, confirming, sending, confirmError, sendError, onConfirm, onSend }: ConfirmWorkProps) {
  const [step, setStep] = useState<'terms' | 'reason'>('terms');
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState<ReasonProblem>();

  const view: ConfirmWorkView =
    step === 'terms'
      ? { step, invite, confirming, error: confirmError }
      : { step, invite, reason, problem, sending, error: sendError };

  return (
    <ConfirmWorkScreen
      view={view}
      tabs={tabs}
      offline={offline}
      onConfirm={onConfirm}
      onSomethingWrong={() => setStep('reason')}
      onReasonChange={(text) => {
        setReason(text);
        setProblem(undefined);
      }}
      onSend={() => {
        const found = checkReason(reason);
        setProblem(found);
        if (found === undefined) onSend(reason.trim());
      }}
      onKeep={() => setStep('terms')}
    />
  );
}
