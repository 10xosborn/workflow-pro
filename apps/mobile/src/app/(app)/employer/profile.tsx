import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { failureKey } from '@/features/account/failures';
import { canEdit, isLocked, type MyEmployer } from '@/features/employer/employer';
import { checkOrgProfile, problemsAfterChange, valuesFrom, type OrgProfileProblems, type OrgProfileValues } from '@/features/employer/employer-profile';
import { EmployerStateScreen } from '@/features/employer/EmployerStateScreen';
import { pickLogo } from '@/features/employer/logo-file';
import { OrgProfileScreen } from '@/features/employer/OrgProfileScreen';
import { useMyEmployer, useSetOrganizationLogo, useUpdateOrganization } from '@/features/employer/queries';
import type { PlaceResults } from '@/features/profile/AreaField';
import { usePlaceSearch } from '@/features/projects/queries';
import { placeSearchDelayMs } from '@/features/projects/use-project-form';
import { goBack } from '@/lib/back';
import { useSession } from '@/lib/session';
import { useOnline } from '@/lib/use-online';

export default function EmployerProfileRoute() {
  const session = useSession();
  const { from } = useLocalSearchParams<{ from?: string }>();
  // The guard opens the app only with a session.
  if (session.status !== 'signed_in') return null;
  return <EmployerProfile userId={session.session.user.id} mode={from === 'setup' ? 'setup' : 'edit'} />;
}

function EmployerProfile({ userId, mode }: { userId: string; mode: 'setup' | 'edit' }) {
  const { t } = useTranslation();
  const router = useRouter();
  const employer = useMyEmployer(userId);
  const title = t('employer.profile.companyTitle');
  if (employer.isPending || employer.isError) {
    return <EmployerStateScreen status={employer.isPending ? 'loading' : 'error'} title={title} onRetry={() => void employer.refetch()} onBack={() => goBack(router)} />;
  }
  // No organisation yet: the first step comes first. Only the owner and admins change the profile.
  if (employer.data === null) return <Redirect href="/employer/setup" />;
  if (!canEdit(employer.data.role)) return <Redirect href="/account" />;
  return <ProfileForm userId={userId} employer={employer.data} mode={mode} />;
}

function ProfileForm({ userId, employer, mode }: { userId: string; employer: MyEmployer; mode: 'setup' | 'edit' }) {
  const { t } = useTranslation();
  const router = useRouter();
  const online = useOnline();
  const update = useUpdateOrganization(userId, employer.org.id);
  const logo = useSetOrganizationLogo(userId, employer.org.id);
  const [logoProblem, setLogoProblem] = useState(false);
  const [values, setValues] = useState<OrgProfileValues>(() => valuesFrom(employer.org));
  const [problems, setProblems] = useState<OrgProfileProblems>({});
  const [placeQuery, setPlaceQuery] = useState('');
  const [searchFor, setSearchFor] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => setSearchFor(placeQuery), placeSearchDelayMs);
    return () => clearTimeout(timer);
  }, [placeQuery]);
  const search = usePlaceSearch(searchFor);
  let placeResults: PlaceResults = { status: 'idle' };
  if (placeQuery.trim().length >= 2) {
    if (search.isError) placeResults = { status: 'error' };
    else if (search.data && searchFor === placeQuery) placeResults = { status: 'done', places: search.data };
    else placeResults = { status: 'searching' };
  }

  const save = async () => {
    if (update.isPending) return;
    const checked = checkOrgProfile(employer.org.type, values);
    if (!checked.ok) {
      setProblems(checked.problems);
      return;
    }
    try {
      await update.mutateAsync(checked.args);
      // In setup the Account tab shows what's left: verification, then (a company) the team.
      if (mode === 'setup') router.replace('/account');
      else goBack(router);
    } catch {
      // The line under the form says what went wrong.
    }
  };

  const locked = employer.org.type === 'company' && isLocked(employer.org) ? (employer.org.verification as 'pending' | 'approved') : null;
  return (
    <OrgProfileScreen
      view={{
        mode,
        type: employer.org.type,
        values,
        problems,
        locked,
        placeQuery,
        placeResults,
        saving: update.isPending,
        error: update.isError ? t(failureKey(update.error)) : undefined,
        logo:
          employer.org.type === 'company'
            ? {
                uri: employer.card.logoUri,
                busy: logo.isPending,
                error: logoProblem ? t('employer.profile.logoFailed') : logo.isError ? t(failureKey(logo.error)) : undefined,
              }
            : undefined,
      }}
      onChooseLogo={() => {
        if (logo.isPending) return;
        setLogoProblem(false);
        logo.reset();
        pickLogo()
          .then((picked) => {
            if (picked.status === 'picked') logo.mutate(picked.uri);
          })
          .catch(() => setLogoProblem(true));
      }}
      onRemoveLogo={() => {
        setLogoProblem(false);
        logo.mutate(null);
      }}
      offline={!online}
      onChange={(next) => {
        setProblems(problemsAfterChange(problems, values, next));
        setValues(next);
        update.reset();
      }}
      onPlaceQuery={setPlaceQuery}
      onSave={() => void save()}
      onBack={() => goBack(router)}
    />
  );
}
