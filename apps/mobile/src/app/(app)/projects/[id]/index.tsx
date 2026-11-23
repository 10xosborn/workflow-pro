import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { StyleSheet } from 'react-native';

import { ClientProjectScreen } from '@/features/projects/ClientProjectScreen';
import { projectScreenOf, siteSetupStep } from '@/features/projects/project-overview';
import type { ProjectSetupView } from '@/features/projects/project-setup';
import { ProjectSetupScreen } from '@/features/projects/ProjectSetupScreen';
import { useProjectOverview, useProjectSetup } from '@/features/projects/queries';
import { useSignedPhoto } from '@/features/projects/spot-review';
import { phoneTimeZone } from '@/lib/phone-zone';
import { useRoleTabs } from '@/lib/tabs';
import { useOnline } from '@/lib/use-online';

/** A spot's photo from the private bucket, kept by expo-image under the photo's id (ENG-15). */
function SpotImage({ path, photoId }: { path: string | null | undefined; photoId: string | undefined }) {
  const link = useSignedPhoto(path);
  if (!link.data) return null;
  return <Image source={{ uri: link.data, cacheKey: photoId }} style={StyleSheet.absoluteFill} contentFit="cover" />;
}

// The client's project (P2 build sheet, step 3; P3 build sheet, step 7): P2's setup, with the site
// record's step once someone has joined, until the first check-in opens the overview.
export default function ProjectRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const online = useOnline();
  const setup = useProjectSetup(id);
  const overview = useProjectOverview(id);
  const tabs = useRoleTabs('employer', 'projects') ?? [];
  const step = overview.data ? siteSetupStep(overview.data) : undefined;
  const lead = overview.data?.crew.find((crew) => crew.is_site_lead)?.name ?? null;

  const openPin = () => router.push({ pathname: '/projects/[id]/pin', params: { id } });
  const openSpot = (spotId: string) => router.push({ pathname: '/projects/[id]/spots/[spotId]/review', params: { id, spotId } });

  if (overview.data && step?.kind === 'done') {
    const project = projectScreenOf(overview.data, phoneTimeZone() ?? 'Africa/Accra', new Date());
    const slab = project.slab;
    return (
      <ClientProjectScreen
        view={{ status: 'ready', project, offlineSince: online ? undefined : new Date(overview.dataUpdatedAt).toISOString() }}
        tabs={tabs}
        renderPhoto={(spotId) => {
          const photo = project.photos.find((candidate) => candidate.spotId === spotId);
          return <SpotImage path={photo?.path} photoId={photo?.photoId} />;
        }}
        onSlabAction={slab.kind === 'pin-proposed' ? openPin : slab.kind === 'spot-proposed' ? () => openSpot(slab.spotId) : undefined}
        onRetry={() => void overview.refetch()}
      />
    );
  }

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
            ? openPin
            : step?.kind === 'spot-proposed'
              ? () => openSpot(step.spotId)
              : undefined
      }
      onChangeSiteLead={() => router.push({ pathname: '/projects/[id]/site-lead', params: { id } })}
    />
  );
}
