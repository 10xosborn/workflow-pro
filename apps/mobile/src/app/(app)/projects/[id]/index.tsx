import { useLocalSearchParams, useRouter } from 'expo-router';

import type { ProjectSetupView } from '@/features/projects/project-setup';
import { ProjectSetupScreen } from '@/features/projects/ProjectSetupScreen';
import { useProjectSetup } from '@/features/projects/queries';
import { useRoleTabs } from '@/lib/tabs';
import { useOnline } from '@/lib/use-online';

export default function ProjectRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const online = useOnline();
  const setup = useProjectSetup(id);
  const tabs = useRoleTabs('employer', 'projects') ?? [];

  let view: ProjectSetupView;
  // Offline, the saved copy stays readable, with when it was saved (DESIGN.md, States).
  if (setup.data) view = { status: 'ready', project: setup.data, offlineSince: online ? undefined : new Date(setup.dataUpdatedAt).toISOString() };
  else if (setup.isError) view = { status: 'error' };
  else view = { status: 'loading' };

  return (
    <ProjectSetupScreen
      view={view}
      tabs={tabs}
      offline={!online}
      onRetry={() => void setup.refetch()}
      onChangeDetails={() => router.push({ pathname: '/projects/[id]/edit', params: { id } })}
    />
  );
}
