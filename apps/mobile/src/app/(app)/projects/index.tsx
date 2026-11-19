import { Redirect, useRouter } from 'expo-router';

import { useMyProjects } from '@/features/projects/queries';
import { ProjectsScreen, type ProjectsView } from '@/features/projects/ProjectsScreen';
import { useSession } from '@/lib/session';
import { useRoleTabs } from '@/lib/tabs';
import { useOnline } from '@/lib/use-online';

export default function ProjectsRoute() {
  const session = useSession();
  // The guard opens the app only with a session.
  if (session.status !== 'signed_in') return null;
  return <Projects userId={session.session.user.id} />;
}

function Projects({ userId }: { userId: string }) {
  const router = useRouter();
  const online = useOnline();
  const projects = useMyProjects(userId);
  const tabs = useRoleTabs('employer', 'projects') ?? [];

  // A client with one project goes straight to it, as the pilot's clients do.
  if (projects.data?.length === 1) return <Redirect href={{ pathname: '/projects/[id]', params: { id: projects.data[0].id } }} />;

  let view: ProjectsView;
  if (projects.data) view = { status: 'ready', projects: projects.data };
  else if (projects.isError) view = { status: 'error' };
  else view = { status: 'loading' };

  return (
    <ProjectsScreen
      view={view}
      tabs={tabs}
      offline={!online}
      onRetry={() => void projects.refetch()}
      onOpen={(id) => router.push({ pathname: '/projects/[id]', params: { id } })}
      onMake={() => router.push('/projects/new')}
    />
  );
}
