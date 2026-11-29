import { Redirect } from 'expo-router';

import { setupStep } from '@/features/account/account';
import { useAccount } from '@/features/account/queries';
import { fixturesMode } from '@/lib/app-env';
import { useSession } from '@/lib/session';

// The start, open to everyone: it sends each person where they belong (P1 sign-in). A screen whose
// guard turns false sends people back here too, so signing in, finishing setup and signing out
// each land on the right screen.
export default function Start() {
  // `npm run web:fixtures` opens a dev build on the state pages: every screen in each state.
  if (fixturesMode) return <Redirect href="/__states" />;
  return <SessionStart />;
}

function SessionStart() {
  const session = useSession();
  const userId = session.status === 'signed_in' ? session.session.user.id : null;
  const account = useAccount(userId);
  if (session.status === 'loading') return null;
  if (userId === null) return <Redirect href="/welcome" />;
  // While the account loads, and if it can't, setup shows the wait or the error.
  // An employer opens on their projects, straight into the one when there's only one; a worker
  // opens on My work (P2).
  if (account.data && setupStep(account.data) === 'done') {
    return <Redirect href={account.data.profile.active_role === 'employer' ? { pathname: '/projects', params: { from: 'start' } } : '/work'} />;
  }
  return <Redirect href="/setup" />;
}
