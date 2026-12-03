import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { failureKey } from '@/features/account/failures';
import { prefsFor, rowsFor } from '@/features/account/notice-settings';
import { NoticeSettingsScreen, type NoticeSettingsView } from '@/features/account/NoticeSettingsScreen';
import { useAccount, useNoticePrefs, useSetNoticePrefs } from '@/features/account/queries';
import { goBack } from '@/lib/back';
import { useSession } from '@/lib/session';
import { useOnline } from '@/lib/use-online';

export default function NoticeSettingsRoute() {
  const session = useSession();
  // The guard opens the app only with a session.
  if (session.status !== 'signed_in') return null;
  return <NoticeSettings userId={session.session.user.id} />;
}

function NoticeSettings({ userId }: { userId: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const online = useOnline();
  const account = useAccount(userId);
  const prefs = useNoticePrefs(userId);
  const save = useSetNoticePrefs(userId);

  let view: NoticeSettingsView;
  if (account.isPending || prefs.isPending) view = { status: 'loading' };
  else if (account.isError || prefs.isError || !account.data) view = { status: 'error' };
  else {
    const { profile } = account.data;
    view = {
      status: 'ready',
      rows: rowsFor({ worker: profile.is_worker, employer: profile.is_employer }),
      prefs: prefs.data,
      error: save.isError ? t(failureKey(save.error)) : undefined,
    };
  }

  return (
    <NoticeSettingsScreen
      view={view}
      offline={!online}
      onRetry={() => void (account.isError ? account.refetch() : prefs.refetch())}
      onBack={() => goBack(router)}
      onToggle={(row, channel, enabled) => save.mutate(prefsFor(row, channel, enabled))}
    />
  );
}
