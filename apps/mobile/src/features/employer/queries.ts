import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { randomUUID } from 'expo-crypto';

import { accountKey } from '@/features/account/queries';
import { projectsKey } from '@/features/projects/queries';
import { getSupabase, type AppSupabaseClient } from '@/lib/supabase';

import { areaLabelOf, type MyEmployer, type OrgPlace, type OrgRole, type OrgType } from './employer';
import type { OrgProfileArgs } from './employer-profile';
import { logoPath } from './logo';
import { logoBytes } from './logo-file';
import type { MyInvite } from './InvitesScreen';
import type { InviteArgs, TeamInvite, TeamMember } from './team';

export const employerKey = (userId: string | null) => ['employer', userId] as const;

/**
 * What joining or leaving a team changes: the person's employer, their account and the projects they
 * read, all read again together (/qa ISSUE-001: a new member's Projects tab kept the list from before).
 */
export function refreshMembership(queryClient: QueryClient, userId: string) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: employerKey(userId) }),
    queryClient.invalidateQueries({ queryKey: accountKey(userId) }),
    queryClient.invalidateQueries({ queryKey: projectsKey(userId) }),
  ]);
}

type PlaceRow = { id: string; name: string; region: string; district: string | null } | null;

/** A logo's public link: the logos bucket is public, and its object names are random (section 4.1). */
export const logoUriOf = (supabase: AppSupabaseClient, path: string | null) => (path ? supabase.storage.from('logos').getPublicUrl(path).data.publicUrl : undefined);

/**
 * The person's employer: the organisation they own, or else the first team they're active on, with
 * its card. None yet means they haven't set one up (P2's first project makes an individual one).
 */
export async function fetchMyEmployer(supabase: AppSupabaseClient, userId: string): Promise<MyEmployer | null> {
  // Oldest first, so someone on two teams who owns neither always opens the same one.
  const memberships = await supabase.from('org_members').select('org_id, role').eq('profile_id', userId).eq('status', 'active').order('created_at');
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

/**
 * Sets the company's logo (set_organization_logo): the picture goes up first, into the company's
 * folder under a new name, then the organisation names it; the old one goes to storage-sweep. With no
 * picture, the logo is removed. A picture that goes up without being named is cleaned up that night
 * (logos_unused_cleanup).
 */
export function useSetOrganizationLogo(userId: string, orgId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (uri: string | null) => {
      const supabase = getSupabase();
      let path: string | null = null;
      if (uri) {
        path = logoPath(orgId, randomUUID());
        const upload = await supabase.storage.from('logos').upload(path, await logoBytes(uri), { contentType: 'image/png', upsert: false });
        if (upload.error) throw upload.error;
      }
      const { error } = await supabase.rpc('set_organization_logo', { p_org_id: orgId, p_path: path ?? sqlNull });
      if (error) throw error;
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: employerKey(userId) }),
  });
}

export const teamKey = (orgId: string) => ['team', orgId] as const;

/** The team as its owner, admins and hiring managers see it: the members (org_team) and the invites waiting. */
export async function fetchTeam(supabase: AppSupabaseClient, orgId: string): Promise<{ members: TeamMember[]; invites: TeamInvite[] }> {
  const [members, invites] = await Promise.all([
    supabase.rpc('org_team', { p_org_id: orgId }),
    supabase.from('org_invites').select('id, phone_e164, email, role, sent_at, expires_at').eq('org_id', orgId).eq('status', 'pending').order('sent_at'),
  ]);
  if (members.error) throw members.error;
  if (invites.error) throw invites.error;
  return {
    members: members.data.map((row) => ({ profileId: row.profile_id, name: (row.full_name as string | null) ?? null, role: row.role })),
    invites: invites.data.map((row) => ({ id: row.id, phone: row.phone_e164, email: row.email, role: row.role, sentAt: row.sent_at, expiresAt: row.expires_at })),
  };
}

export function useTeam(orgId: string | null) {
  return useQuery({ queryKey: teamKey(orgId ?? ''), queryFn: () => fetchTeam(getSupabase(), orgId as string), enabled: orgId !== null, retry: 1 });
}

/** One team change, then the team again. Each command is the database's, with its own refusals. */
function useTeamChange<T>(orgId: string, send: (args: T) => PromiseLike<{ error: unknown }>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (args: T) => {
      const { error } = await send(args);
      if (error) throw error;
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: teamKey(orgId) }),
  });
}

/** Invites someone with the id the form made, so a retry after a lost answer is a replay (section 3). */
export const useInviteMember = (orgId: string) =>
  useTeamChange(orgId, ({ id, args }: { id: string; args: InviteArgs }) =>
    getSupabase().rpc('invite_member', { p_id: id, p_org_id: orgId, p_role: args.role, p_phone_e164: args.phone ?? undefined, p_email: args.email ?? undefined }),
  );
export const useResendInvite = (orgId: string) => useTeamChange(orgId, (id: string) => getSupabase().rpc('resend_invite', { p_id: id }));
export const useWithdrawInvite = (orgId: string) => useTeamChange(orgId, (id: string) => getSupabase().rpc('withdraw_invite', { p_id: id }));
export const useSetMemberRole = (orgId: string) =>
  useTeamChange(orgId, ({ profileId, role }: { profileId: string; role: OrgRole }) => getSupabase().rpc('set_member_role', { p_org_id: orgId, p_profile_id: profileId, p_role: role }));
export const useRemoveMember = (orgId: string) => useTeamChange(orgId, (profileId: string) => getSupabase().rpc('remove_member', { p_org_id: orgId, p_profile_id: profileId }));

export const invitesKey = (userId: string | null) => ['org-invites', userId] as const;

/** Invites to a team waiting for the signed-in person, matched by their verified number or address. */
export async function fetchMyInvites(supabase: AppSupabaseClient): Promise<MyInvite[]> {
  const { data, error } = await supabase.rpc('my_org_invites');
  if (error) throw error;
  return data.map((row) => ({
    id: row.id,
    orgId: row.org_id,
    orgType: row.org_type,
    orgName: (row.org_name as string | null) ?? null,
    logoUri: row.org_type === 'company' ? logoUriOf(supabase, (row.logo_path as string | null) ?? null) : undefined,
    verified: row.verified,
    role: row.role,
    invitedBy: (row.invited_by_name as string | null) ?? null,
    expiresAt: row.expires_at,
  }));
}

export function useMyInvites(userId: string | null) {
  return useQuery({ queryKey: invitesKey(userId), queryFn: () => fetchMyInvites(getSupabase()), enabled: userId !== null, retry: 1 });
}

/** Joins the team (accept_org_invite): the person becomes a member, on the employer side of the app. */
export function useAcceptInvite(userId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await getSupabase().rpc('accept_org_invite', { p_id: id });
      if (error) throw error;
    },
    onSettled: async () => {
      await queryClient.invalidateQueries({ queryKey: invitesKey(userId) });
      await refreshMembership(queryClient, userId);
    },
  });
}

export function useDeclineInvite(userId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await getSupabase().rpc('decline_org_invite', { p_id: id });
      if (error) throw error;
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: invitesKey(userId) }),
  });
}
