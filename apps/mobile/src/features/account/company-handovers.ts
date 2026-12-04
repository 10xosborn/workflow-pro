import { useQuery } from '@tanstack/react-query';

import { getSupabase, type AppSupabaseClient } from '@/lib/supabase';

// Who takes over each company the person owns, for the delete screen (the owner's answer of 3 Dec
// 2026): the admin who joined the team first, or nobody, until Kraphtsmen's team names an owner when
// someone on the team asks. The database decides the same way when the account goes (delete_account).

export type CompanyHandover = {
  orgId: string;
  orgName: string;
  /** The admin who takes over, with their name if they gave one; null when there's no admin to. */
  successor: { name: string | null } | null;
  /** Whether anyone else is on the company's team. */
  hasTeam: boolean;
};

export const companyHandoversKey = (userId: string | null) => ['company-handovers', userId] as const;

export async function fetchCompanyHandovers(supabase: AppSupabaseClient): Promise<CompanyHandover[]> {
  const { data, error } = await supabase.rpc('my_company_handovers');
  if (error) throw error;
  // A company with no admin to take over comes with no successor (the generated types don't say so).
  return (data ?? []).map((row) => {
    const successorId = (row.successor_id as string | null) ?? null;
    return {
      orgId: row.org_id,
      orgName: row.org_name,
      successor: successorId === null ? null : { name: (row.successor_name as string | null) ?? null },
      hasTeam: row.has_team,
    };
  });
}

/** Only an employer can own a company, so nobody else asks. */
export function useCompanyHandovers(userId: string | null, employer: boolean) {
  return useQuery({
    queryKey: companyHandoversKey(userId),
    queryFn: () => fetchCompanyHandovers(getSupabase()),
    enabled: userId !== null && employer,
    retry: 1,
  });
}
