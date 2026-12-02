import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { failureKey } from '@/features/account/failures';
import { useDocuments, useUploadsOpen } from '@/features/documents/queries';
import { ProfileScreen, type ProfileView } from '@/features/profile/ProfileScreen';
import { usePortraitUrl, usePublish, useSetAvailability, useSkills, useTrades, useUnpublish, useWorkerProfile } from '@/features/profile/queries';
import { availabilityNow, busyDraftDay, busyUntilRange, resumeStep, type BuildStep } from '@/features/profile/worker-profile';
import { useSession } from '@/lib/session';
import { useRoleTabs } from '@/lib/tabs';
import { useOnline } from '@/lib/use-online';

export default function ProfileRoute() {
  const session = useSession();
  // The guard opens the app only with a session.
  if (session.status !== 'signed_in') return null;
  return <Profile userId={session.session.user.id} />;
}

/** The worker's Profile tab (slice 1.2, step 5). */
function Profile({ userId }: { userId: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const online = useOnline();
  const tabs = useRoleTabs('worker', 'profile') ?? [];
  const profile = useWorkerProfile(userId);
  const trades = useTrades();
  const skills = useSkills(userId);
  const portrait = usePortraitUrl(profile.data?.portraitPath ?? null);
  const publish = usePublish(userId);
  const unpublish = useUnpublish(userId);
  const setAvailability = useSetAvailability(userId);
  const uploadsOpen = useUploadsOpen();
  // With uploads closed, the row stays for a worker who already has documents, to see them.
  const documents = useDocuments(uploadsOpen.data === false ? userId : null);
  const [busyDraft, setBusyDraft] = useState<{ day: string | null } | null>(null);
  const now = new Date();

  const failure = publish.error ?? unpublish.error ?? setAvailability.error;
  let view: ProfileView;
  if (profile.data && trades.data && skills.data) {
    view = profile.data.started
      ? {
          status: 'ready',
          profile: profile.data,
          trades: trades.data,
          skills: skills.data,
          portraitUri: portrait.data,
          availability: availabilityNow(profile.data.availability, now),
          busyDraft,
          busyRange: busyUntilRange(now),
          settingAvailability: setAvailability.isPending,
          publishing: publish.isPending,
          unpublishing: unpublish.isPending,
          error: failure ? t(failureKey(failure)) : undefined,
        }
      : { status: 'empty' };
  } else if (profile.isError || trades.isError || skills.isError) {
    view = { status: 'error' };
  } else {
    view = { status: 'loading' };
  }

  const open = (step: BuildStep, mode: 'build' | 'edit') => router.push({ pathname: '/profile/build/[step]', params: { step, mode } });
  return (
    <ProfileScreen
      view={view}
      tabs={tabs}
      offline={!online}
      savedAt={online || !profile.dataUpdatedAt ? undefined : new Date(profile.dataUpdatedAt).toISOString()}
      onBuild={() => open(profile.data ? resumeStep(profile.data) : 'about', 'build')}
      onEdit={(step) => open(step, 'edit')}
      onPublish={() => publish.mutate()}
      onUnpublish={() => unpublish.mutate()}
      onAvailableNow={() => setAvailability.mutate({ kind: 'available_now' })}
      onBusyOpen={() => setBusyDraft({ day: profile.data ? busyDraftDay(profile.data.availability, new Date()) : null })}
      onBusyDay={(day) => setBusyDraft({ day })}
      onBusySave={() => {
        const day = busyDraft?.day;
        if (day) setAvailability.mutate({ kind: 'busy_until', until: day }, { onSuccess: () => setBusyDraft(null) });
      }}
      onBusyCancel={() => setBusyDraft(null)}
      onAccount={() => router.push('/account')}
      onDocuments={uploadsOpen.data || (documents.data?.length ?? 0) > 0 ? () => router.push('/profile/documents') : undefined}
      onRetry={() => {
        void profile.refetch();
        void trades.refetch();
        void skills.refetch();
      }}
    />
  );
}
