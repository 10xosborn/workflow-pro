import { useLocalSearchParams, useRouter } from 'expo-router';

import type { ProjectFormValues } from '@/features/projects/project-form';
import { ProjectFormScreen } from '@/features/projects/ProjectFormScreen';
import { ProjectSetupScreen } from '@/features/projects/ProjectSetupScreen';
import { useProjectSetup, useUpdateProject } from '@/features/projects/queries';
import { useProjectForm } from '@/features/projects/use-project-form';
import { goBack } from '@/lib/back';
import { useSession } from '@/lib/session';
import { useOnline } from '@/lib/use-online';

export default function EditProjectRoute() {
  const session = useSession();
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const setup = useProjectSetup(id);
  // The guard opens the app only with a session.
  if (session.status !== 'signed_in') return null;
  // Until the project loads, the screen behind waits with it; a failure offers Try again there. A
  // pushed screen carries the slab without tabs (DESIGN.md, Layout).
  if (!setup.data) {
    return <ProjectSetupScreen view={setup.isError ? { status: 'error' } : { status: 'loading' }} onRetry={() => void setup.refetch()} />;
  }
  const project = setup.data;
  const initial: ProjectFormValues = {
    name: project.name,
    place: project.placeId && project.area ? { id: project.placeId, name: project.area.place, region: project.area.region, district: project.area.district } : null,
    address: project.address ?? '',
    ghanaPost: project.ghanaPost ?? '',
    days: project.days,
    start: project.start,
    end: project.end,
    yourName: '',
    endDate: project.endDate,
  };
  return <EditProject id={id} userId={session.session.user.id} initial={initial} onDone={() => goBack(router)} />;
}

function EditProject({ id, userId, initial, onDone }: { id: string; userId: string; initial: ProjectFormValues; onDone: () => void }) {
  const router = useRouter();
  const online = useOnline();
  const update = useUpdateProject(id, userId);
  const form = useProjectForm({
    initial,
    mode: 'edit',
    askName: false,
    saving: update.isPending,
    submit: async (value) => {
      await update.mutateAsync(value);
      onDone();
    },
  });
  return (
    <ProjectFormScreen
      view={form.view}
      offline={!online}
      onChange={form.change}
      onPlaceQuery={form.setPlaceQuery}
      onSave={() => void form.save()}
      onBack={() => goBack(router)}
    />
  );
}
