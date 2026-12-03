import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { accountKey } from '@/features/account/queries';
import { getSupabase, type AppSupabaseClient } from '@/lib/supabase';

import { areaLabelOf, type MyEmployer, type OrgPlace, type OrgRole, type OrgType } from './employer';
import type { OrgProfileArgs } from './employer-profile';

export const employerKey = (userId: string | null) => ['employer', userId] as const;

type PlaceRow = { id: string; name: string; region: string; district: string | null } | null;

/** A logo's public link: the logos bucket is public, and its object names are random (section 4.1). */
export const logoUriOf = (supabase: AppSupabaseClient, path: string | null) => (path ? supabase.storage.from('logos').getPublicUrl(path).data.publicUrl : undefined);

/**
 * The person's employer: the organisation they own, or else the first team they're active on, with
 * its card. None yet means they haven't set one up (P2's first project makes an individual one).
 */
export async function fetchMyEmployer(supabase: AppSupabaseClient, userId: string): Promise<MyEmployer | null> {
  const memberships = await supabase.from('org_members').select('org_id, role').eq('profile_id', userId).eq('status', 'active');
  if (memberships.error) throw memberships.error;
  const rows = memberships.data as { org_id: string; role: OrgRole }[];
  const mine = rows.find((row) => row.role === 'owner') ?? rows[0];
  if (!mine) return null;
  // Neither read needs the other, so they go together.
  const [org, card] = await Promise.all([
    supabase.from('organizations').select('*, place:places(id, name, region, district)').eq('id', mine.org_id).single(),
    supabase.from('org_cards').select('name, verified, place:places(name, region)').eq('org_id', mine.org_id).maybeSingle(),
  ]);
  if (org.error) throw org.error;
  if (card.error) throw card.error;
  const o = org.data;
  const place = o.place as unknown as PlaceRow;
  const cardPlace = (card.data?.place as unknown as { name: string; region: string } | null) ?? null;
  return {
    role: mine.role,
    org: {
      id: o.id,
      type: o.type,
      name: o.name,
      verification: o.verification_status,
      logoPath: o.logo_path,
      industry: o.industry,
      size: o.size,
      addressText: o.address_text,
      place: place ? ({ id: place.id, name: place.name, region: place.region, district: place.district ?? null } satisfies OrgPlace) : null,
      website: o.website,
      description: o.description,
      projectTypes: o.project_types,
      registrationNumber: o.registration_number,
      tin: o.tin,
    },
    card: {
      orgId: o.id,
      type: o.type,
      // An individual's card carries their profile's name (the card's trigger keeps it).
      name: card.data?.name ?? o.name,
      logoUri: o.type === 'company' ? logoUriOf(supabase, o.logo_path) : undefined,
      verified: card.data?.verified ?? false,
      areaLabel: areaLabelOf(cardPlace),
    },
  };
}

export function useMyEmployer(userId: string | null) {
  return useQuery({
    queryKey: employerKey(userId),
    queryFn: () => fetchMyEmployer(getSupabase(), userId as string),
    enabled: userId !== null,
    retry: 1,
  });
}

/**
 * Sets the employer up as a company (with its name) or an individual (SUPER_PROMPT 5.3, step 1).
 * Safe to repeat: it completes an organisation P2's first project made, or changes the type before
 * any check started.
 */
export function useSetUpOrganization(userId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ type, name }: { type: OrgType; name: string | null }) => {
      const { data, error } = await getSupabase().rpc('set_up_organization', { p_type: type, p_name: name ?? undefined });
      if (error) throw error;
      return data;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: employerKey(userId) });
      await queryClient.invalidateQueries({ queryKey: accountKey(userId) });
    },
  });
}

// RPC arguments the generated types call non-null; null clears a field.
const sqlNull = null as unknown as string;

/** Saves the profile (update_organization): the owner or an admin; an individual's town and note only. */
export function useUpdateOrganization(userId: string, orgId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (args: OrgProfileArgs) => {
      const { data, error } = await getSupabase().rpc('update_organization', {
        p_org_id: orgId,
        p_name: args.name ?? sqlNull,
        p_industry: args.industry ?? sqlNull,
        p_size: args.size ?? (sqlNull as never),
        p_address_text: args.addressText ?? sqlNull,
        p_place_id: args.placeId ?? sqlNull,
        p_website: args.website ?? sqlNull,
        p_description: args.description ?? sqlNull,
        p_project_types: args.projectTypes,
        p_registration_number: args.registrationNumber ?? sqlNull,
        p_tin: args.tin ?? sqlNull,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: employerKey(userId) }),
  });
}
