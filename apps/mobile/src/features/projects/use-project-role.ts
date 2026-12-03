import { useSession } from '@/lib/session';

import { useProjectRole } from './queries';

/** The signed-in person's role in a project's team, for what its screens offer (section 8). */
export function useMyProjectRole(id: string) {
  const session = useSession();
  return useProjectRole(id, session.status === 'signed_in' ? session.session.user.id : null);
}
