import { useLocalSearchParams, useRouter } from 'expo-router';

import { canApproveSite, canChangeProject } from '@/features/employer/employer';
import { ClientProjectScreen } from '@/features/projects/ClientProjectScreen';
import { projectScreenOf, siteSetupStep } from '@/features/projects/project-overview';
import { setupFact, type ProjectSetupView } from '@/features/projects/project-setup';
import { ProjectSetupScreen } from '@/features/projects/ProjectSetupScreen';
import { useProjectOverview, useProjectRole, useProjectSetup } from '@/features/projects/queries';
import { SpotImage } from '@/features/projects/SpotImage';
import { useMarkInteractive } from '@/lib/observe';
import { phoneTimeZone } from '@/lib/phone-zone';
import { useSession } from '@/lib/session';
import { useRoleTabs } from '@/lib/tabs';
import { useOnline } from '@/lib/use-online';

// The client's project (P2 build sheet, step 3; P3 build sheet, step 7): P2's setup, with the site
// record's step once someone has joined, until the first check-in opens the overview.
export default function ProjectRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const online = useOnline();
  const session = useSession();
  const setup = useProjectSetup(id);
  const overview = useProjectOverview(id);
  // What the person may do here follows their role in the project's team (section 8): until it's
  // known, nothing that changes the project shows.
  const role = useProjectRole(id, session.status === 'signed_in' ? session.session.user.id : null);
  const changes = role.isSuccess && canChangeProject(role.data);
  const approves = role.isSuccess && canApproveSite(role.data);
  const tabs = useRoleTabs('employer', 'projects') ?? [];
  const step = overview.data ? siteSetupStep(overview.data) : undefined;
  const lead = overview.data?.crew.find((crew) => crew.is_site_lead)?.name ?? null;
  // A client with one project opens here, ready once they see the project past its setup or the
  // setup itself, never the skeleton while the setup read loads (the /review of PR #11).
  useMarkInteractive(step?.kind === 'done' || !setup.isPending);

  const openPin = () => router.push({ pathname: '/projects/[id]/pin', params: { id } });
  const openSpot = (spotId: string) => router.push({ pathname: '/projects/[id]/spots/[spotId]/review', params: { id, spotId } });

  if (overview.data && step?.kind === 'done') {
    const project = projectScreenOf(overview.data, phoneTimeZone() ?? 'Africa/Accra', new Date());
    const slab = project.slab;
    const shownDay = overview.data.day;
    return (
      <ClientProjectScreen
        view={{ status: 'ready', project, offlineSince: online ? undefined : new Date(overview.dataUpdatedAt).toISOString() }}
        tabs={tabs}
        renderPhoto={(spotId) => {
          const photo = project.photos.find((candidate) => candidate.spotId === spotId);
          return <SpotImage path={photo?.path} photoId={photo?.photoId} />;
        }}
        onSlabAction={approves && slab.kind === 'pin-proposed' ? openPin : approves && slab.kind === 'spot-proposed' ? () => openSpot(slab.spotId) : undefined}
        // A photo opens its spot day by day, on the day this screen shows.
        onOpenSpot={(spotId) => router.push({ pathname: '/projects/[id]/spots/[spotId]', params: { id, spotId, day: shownDay } })}
        onRetry={() => void overview.refetch()}
      />
    );
  }

  // Once someone has joined, the screen needs the site record: a failed read of it is the screen's
  // error, with Try again (DS-12), not P2's crew fact as if all were well (/qa ISSUE-002). Before
  // then, and offline, P2's copy stands.
  const fact = setup.data ? setupFact(setup.data).kind : undefined;
  const siteRecordDue = fact === 'joined' || fact === 'all-joined';
  const overviewFailed = siteRecordDue && online && overview.isError && !overview.data;

  let view: ProjectSetupView;
  // Offline, the saved copy stays readable, with when it was saved (DESIGN.md, States).
  if (setup.data && !overviewFailed) view = { status: 'ready', project: setup.data, offlineSince: online ? undefined : new Date(setup.dataUpdatedAt).toISOString() };
  else if (setup.isError || overviewFailed) view = { status: 'error' };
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
      onChangeDetails={changes ? () => router.push({ pathname: '/projects/[id]/edit', params: { id } }) : undefined}
      site={step ? { step, lead } : undefined}
      // What waits for the client opens from the slab.
      // Only the owner and admins name the site lead and check the pin and spots (section 8).
      onSlabAction={
        !approves
          ? undefined
          : step?.kind === 'name-site-lead'
            ? () => router.push({ pathname: '/projects/[id]/site-lead', params: { id } })
            : step?.kind === 'pin-proposed'
              ? openPin
              : step?.kind === 'spot-proposed'
                ? () => openSpot(step.spotId)
                : undefined
      }
      onChangeSiteLead={approves ? () => router.push({ pathname: '/projects/[id]/site-lead', params: { id } }) : undefined}
    />
  );
}
