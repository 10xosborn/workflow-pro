import { randomUUID } from 'expo-crypto';
import { useRouter } from 'expo-router';
import { useState } from 'react';

import { useAccount } from '@/features/account/queries';
import { newProjectValues } from '@/features/projects/project-form';
import { ProjectFormScreen } from '@/features/projects/ProjectFormScreen';
import { useCreateProject } from '@/features/projects/queries';
import { useProjectForm } from '@/features/projects/use-project-form';
import { goBack } from '@/lib/back';
import { useSession } from '@/lib/session';
import { useOnline } from '@/lib/use-online';

export default function NewProjectRoute() {
  const session = useSession();
  // The guard opens the app only with a session.
  if (session.status !== 'signed_in') return null;
  return <NewProject userId={session.session.user.id} />;
}

function NewProject({ userId }: { userId: string }) {
  const router = useRouter();
  const online = useOnline();
  const account = useAccount(userId);
  const create = useCreateProject(userId);
  // One id for this form, so a save retried after a lost answer makes no second project.
  const [id] = useState(() => randomUUID());
  const form = useProjectForm({
    initial: newProjectValues,
    mode: 'create',
    askName: account.data?.profile.full_name == null,
    saving: create.isPending,
    submit: async (value) => {
      const project = await create.mutateAsync({ id, value });
      router.replace({ pathname: '/projects/[id]', params: { id: project.id } });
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
