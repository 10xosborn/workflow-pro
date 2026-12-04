import { describe, expect, it, jest } from '@jest/globals';

import type { AppSupabaseClient } from '@/lib/supabase';

import { fetchCompanyHandovers } from '../company-handovers';

function fakeClient(answer: { data: unknown; error: unknown }) {
  const rpc = jest.fn(async (_name: string) => answer);
  return { client: { rpc } as unknown as AppSupabaseClient, rpc };
}

describe('fetchCompanyHandovers', () => {
  it("reads who takes over each company, and a company with no admin as having nobody to", async () => {
    const { client, rpc } = fakeClient({
      data: [
        { org_id: 'o-1', org_name: 'Darko Works Ltd', successor_id: 'p-1', successor_name: 'Kwame Nkansah', has_team: true },
        { org_id: 'o-2', org_name: 'Annor Builders Ltd', successor_id: null, successor_name: null, has_team: true },
        { org_id: 'o-3', org_name: 'Mensah Joinery', successor_id: 'p-2', successor_name: null, has_team: true },
      ],
      error: null,
    });

    await expect(fetchCompanyHandovers(client)).resolves.toEqual([
      { orgId: 'o-1', orgName: 'Darko Works Ltd', successor: { name: 'Kwame Nkansah' }, hasTeam: true },
      { orgId: 'o-2', orgName: 'Annor Builders Ltd', successor: null, hasTeam: true },
      { orgId: 'o-3', orgName: 'Mensah Joinery', successor: { name: null }, hasTeam: true },
    ]);
    expect(rpc).toHaveBeenCalledWith('my_company_handovers');
  });

  it('passes on what the database said when the read fails', async () => {
    const failure = { code: 'PGRST301', message: 'JWT expired' };
    await expect(fetchCompanyHandovers(fakeClient({ data: null, error: failure }).client)).rejects.toBe(failure);
  });
});
