import { useMutation, useQueryClient } from '@tanstack/react-query';
import * as Crypto from 'expo-crypto';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { failureKey } from '@/features/account/failures';
import { canApproveSite } from '@/features/employer/employer';
import type { TradeKey } from '@/features/projects/client-project';
import { projectOverviewKey, useProjectOverview } from '@/features/projects/queries';
import { SiteLeadScreen, type SiteLeadView } from '@/features/projects/SiteLeadScreen';
import { useMyProjectRole } from '@/features/projects/use-project-role';
import { goBack } from '@/lib/back';
import { getSupabase } from '@/lib/supabase';
import { useOnline } from '@/lib/use-online';

// The site-lead setting (SR-17), from the project screen.
export default function SiteLeadRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const router = useRouter();
  const online = useOnline();
  const queryClient = useQueryClient();
  const role = useMyProjectRole(id);
  const overview = useProjectOverview(id);
  const [chosen, setChosen] = useState<string | null>(null);
  // One command id per choice, so a resend after a lost answer replays and a new choice is a new command.
  const command = useRef<{ contractId: string; id: string } | null>(null);

  const current = overview.data?.project.site_lead_contract_id ?? null;
  const save = useMutation({
    mutationFn: async (contractId: string) => {
      if (command.current?.contractId !== contractId) command.current = { contractId, id: Crypto.randomUUID() };
      const { error } = await getSupabase().rpc('set_site_lead', {
        p_id: id,
        p_expected_lead: current as string,
        p_command_id: command.current.id,
        p_contract_id: contractId,
      });
      if (error) throw error;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: projectOverviewKey(id) });
      goBack(router);
    },
    // A lost race reads the project again, so the screen shows the site lead as it is now (DS-18).
    onError: () => void overview.refetch(),
  });

  // Only the owner and admins name the site lead (section 8): anyone else who opens it goes back to the project.
  if (role.isSuccess && !canApproveSite(role.data)) return <Redirect href={{ pathname: '/projects/[id]', params: { id } }} />;
  let view: SiteLeadView;
  if (overview.data) {
    view = {
      status: 'ready',
      projectName: overview.data.project.name,
      crew: overview.data.crew.map((crew) => ({ contractId: crew.contract_id, name: crew.name, trade: crew.trade_key as TradeKey, current: crew.is_site_lead })),
      saving: save.isPending,
      error: save.isError ? t(failureKey(save.error)) : undefined,
    };
  } else view = overview.isError ? { status: 'error' } : { status: 'loading' };

  return (
    <SiteLeadScreen
      view={view}
      chosen={chosen}
      offline={!online}
      onChoose={(contractId) => {
        setChosen(contractId);
        save.reset();
      }}
      onSave={() => chosen && save.mutate(chosen)}
      onBack={() => goBack(router)}
      onRetry={() => void overview.refetch()}
    />
  );
}
