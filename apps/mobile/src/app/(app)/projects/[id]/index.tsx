import { useLocalSearchParams, useRouter } from 'expo-router';

import { siteSetupStep } from '@/features/projects/project-overview';
import type { ProjectSetupView } from '@/features/projects/project-setup';
import { ProjectSetupScreen } from '@/features/projects/ProjectSetupScreen';
import { useProjectOverview, useProjectSetup } from '@/features/projects/queries';
import { useRoleTabs } from '@/lib/tabs';
import { useOnline } from '@/lib/use-online';

export default function ProjectRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const online = useOnline();
  const setup = useProjectSetup(id);
  const overview = useProjectOverview(id);
  const step = overview.data ? siteSetupStep(overview.data) : undefined;
  const lead = overview.data?.crew.find((crew) => crew.is_site_lead)?.name ?? null;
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
      onRetry={() => {
        void setup.refetch();
        void overview.refetch();
      }}
      onChangeDetails={() => router.push({ pathname: '/projects/[id]/edit', params: { id } })}
      site={step ? { step, lead } : undefined}
      // What waits for the client opens from the slab.
      onSlabAction={
        step?.kind === 'name-site-lead'
          ? () => router.push({ pathname: '/projects/[id]/site-lead', params: { id } })
          : step?.kind === 'pin-proposed'
            ? () => router.push({ pathname: '/projects/[id]/pin', params: { id } })
            : step?.kind === 'spot-proposed'
              ? () => router.push({ pathname: '/projects/[id]/spots/[spotId]/review', params: { id, spotId: step.spotId } })
              : undefined
      }
      onChangeSiteLead={() => router.push({ pathname: '/projects/[id]/site-lead', params: { id } })}
    />
  );
}
