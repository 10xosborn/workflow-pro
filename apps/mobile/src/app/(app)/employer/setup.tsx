import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { failureKey } from '@/features/account/failures';
import { checkCompanyName, type OrgType } from '@/features/employer/employer';
import { EmployerSetupScreen, type CompanyNameProblem } from '@/features/employer/EmployerSetupScreen';
import { useMyEmployer, useSetUpOrganization } from '@/features/employer/queries';
import { goBack } from '@/lib/back';
import { useSession } from '@/lib/session';
import { useOnline } from '@/lib/use-online';

export default function EmployerSetupRoute() {
  const session = useSession();
  // The guard opens the app only with a session.
  if (session.status !== 'signed_in') return null;
  return <EmployerSetup userId={session.session.user.id} />;
}

function EmployerSetup({ userId }: { userId: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const online = useOnline();
  const employer = useMyEmployer(userId);
  const setUp = useSetUpOrganization(userId);
  const [type, setType] = useState<OrgType | null>(null);
  const [name, setName] = useState('');
  const [nameProblem, setNameProblem] = useState<CompanyNameProblem>();
  const [prefilled, setPrefilled] = useState(false);

  // An organisation P2's first project made, or one set up before, opens chosen, with its name.
  useEffect(() => {
    if (prefilled || !employer.isSuccess) return;
    const org = employer.data?.org;
    if (org) {
      setType(org.type);
      setName(org.name ?? '');
    }
    setPrefilled(true);
  }, [prefilled, employer.isSuccess, employer.data]);

  const save = async () => {
    if (type === null || setUp.isPending) return;
    let checkedName: string | null = null;
    if (type === 'company') {
      const checked = checkCompanyName(name);
      if (!checked.ok) {
        setNameProblem(checked.problem);
        return;
      }
      checkedName = checked.name;
    }
    try {
      await setUp.mutateAsync({ type, name: checkedName });
      router.replace({ pathname: '/employer/profile', params: { from: 'setup' } });
    } catch {
      // The line under the form says what went wrong.
    }
  };

  return (
    <EmployerSetupScreen
      view={{ type, name, nameProblem, saving: setUp.isPending, error: setUp.isError ? t(failureKey(setUp.error)) : undefined }}
      offline={!online}
      onChooseType={(next) => {
        setType(next);
        setUp.reset();
      }}
      onChangeName={(next) => {
        setName(next);
        setNameProblem(undefined);
        setUp.reset();
      }}
      onSave={() => void save()}
      onBack={() => goBack(router)}
    />
  );
}
