import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';

import { canMakeProjects } from '@/features/employer/employer';
import { useMyEmployer } from '@/features/employer/queries';
import { useMyProjects } from '@/features/projects/queries';
import { ProjectsScreen, type ProjectsView } from '@/features/projects/ProjectsScreen';
import { useMarkInteractive } from '@/lib/observe';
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
  const { from } = useLocalSearchParams<{ from?: string }>();
  const online = useOnline();
  const projects = useMyProjects(userId);
  // A site supervisor reads the team's projects but makes none (section 8).
  const employer = useMyEmployer(userId);
  const makes = employer.isSuccess && canMakeProjects(employer.data?.role ?? null);
  const tabs = useRoleTabs('employer', 'projects') ?? [];

  // Opening the app, a client with one project goes straight to it, as the pilot's clients do. The
  // Projects tab always shows the list, so a second project can be made from it.
  const opensProject = from === 'start' && projects.data?.length === 1;
  // An employer's app opens here, ready once the list (or its error) shows; the project marks
  // itself when the app goes straight there.
  useMarkInteractive(!projects.isPending && !opensProject);
  if (opensProject && projects.data) return <Redirect href={{ pathname: '/projects/[id]', params: { id: projects.data[0].id } }} />;

  let view: ProjectsView;
  // Offline, the saved list stays readable, with when it was saved (DESIGN.md, States).
  if (projects.data) view = { status: 'ready', projects: projects.data, offlineSince: online ? undefined : new Date(projects.dataUpdatedAt).toISOString() };
  else if (projects.isError) view = { status: 'error' };
  else view = { status: 'loading' };

  return (
    <ProjectsScreen
      view={view}
      tabs={tabs}
      offline={!online}
      onRetry={() => void projects.refetch()}
      onOpen={(id) => router.push({ pathname: '/projects/[id]', params: { id } })}
      onMake={makes ? () => router.push('/projects/new') : undefined}
    />
  );
}
