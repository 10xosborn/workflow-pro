import { randomUUID } from 'expo-crypto';
import { Redirect, useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useAccount } from '@/features/account/queries';
import { canMakeProjects, projectOrgOf, type MyEmployer } from '@/features/employer/employer';
import { EmployerStateScreen } from '@/features/employer/EmployerStateScreen';
import { useMyEmployer } from '@/features/employer/queries';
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
  return <NewProjectFor userId={session.session.user.id} />;
}

/** Which organisation the project goes to comes first: a team member's goes to their team's. */
function NewProjectFor({ userId }: { userId: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const employer = useMyEmployer(userId);
  if (employer.isPending || employer.isError) {
    return (
      <EmployerStateScreen
        status={employer.isPending ? 'loading' : 'error'}
        title={t('project.form.newTitle')}
        onRetry={() => void employer.refetch()}
        onBack={() => goBack(router)}
      />
    );
  }
  // A site supervisor reads the team's projects but makes none (section 8).
  if (!canMakeProjects(employer.data?.role ?? null)) return <Redirect href="/projects" />;
  return <NewProject userId={userId} employer={employer.data} />;
}

function NewProject({ userId, employer }: { userId: string; employer: MyEmployer | null }) {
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
      const project = await create.mutateAsync({ id, value, orgId: projectOrgOf(employer) });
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
