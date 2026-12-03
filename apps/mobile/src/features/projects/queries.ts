import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { crewStatus, workingDaysFrom, type ProjectValue } from '@workflow-pro/shared';

import { accountKey } from '@/features/account/queries';
import type { OrgRole } from '@/features/employer/employer';
import { getSupabase, type AppSupabaseClient } from '@/lib/supabase';

import { areaOf, type Area } from './area';
import { fetchPinReview } from './pin-review';
import { projectOverviewSchema, type ProjectOverviewData } from './project-overview';
import type { TradeKey } from './client-project';
import type { PlaceOption } from './project-form';
import type { ProjectSetup } from './project-setup';
import type { ProjectListItem } from './ProjectsScreen';
import { fetchSpotDays, type SpotDaysPage } from './spot-series';

export const projectsKey = (userId: string | null) => ['projects', userId] as const;
export const projectKey = (id: string) => ['project', id] as const;
export const projectRoleKey = (id: string, userId: string | null) => ['project-role', id, userId] as const;
export const projectOverviewKey = (id: string) => ['project-overview', id] as const;
export const pinReviewKey = (id: string) => ['pin-review', id] as const;
export const spotDaysKey = (spotId: string) => ['spot-days', spotId] as const;

// Supabase's generated types make every function argument non-null, but these SQL commands take
// null for an optional field left empty.
const sqlNull = null as unknown as string;

const area = (place: { name: string; region: string; district: string | null } | null): Area | null => (place ? areaOf(place) : null);

/** The projects of the organisations the person belongs to (their Projects tab), oldest first. */
export async function fetchMyProjects(supabase: AppSupabaseClient, userId: string): Promise<ProjectListItem[]> {
  const orgs = await supabase.from('org_members').select('org_id').eq('profile_id', userId).eq('status', 'active');
  if (orgs.error) throw orgs.error;
  if (orgs.data.length === 0) return [];
  const { data, error } = await supabase
    .from('projects')
    .select('id, name, place:places(name, region, district)')
    .in(
      'org_id',
      orgs.data.map((row) => row.org_id),
    )
    .order('created_at');
  if (error) throw error;
  return data.map((row) => ({ id: row.id, name: row.name, area: area(row.place) }));
}

/**
 * The columns `project_crew()` returns. The generated types call them all non-null; a cleared
 * record has no name, a record has only its own basis's amount, and one never confirmed has no
 * contract.
 */
type ProjectCrewRow = {
  id: string;
  name_given: string | null;
  status: string;
  trade_key: string;
  pay_basis: string;
  daily_rate_pesewas: number | null;
  weekly_wage_pesewas: number | null;
  expires_at: string;
  superseded: boolean;
  contract_status: string | null;
};

/**
 * One project with its crew, as the client's setup screen shows it. The crew comes from
 * `project_crew()`: names, trades, pay and statuses, never numbers or notes (OPEN-2), in the order
 * they were recorded, since a resend moves sent_at, not the person's place in the list.
 */
export async function fetchProjectSetup(supabase: AppSupabaseClient, id: string, now = new Date()): Promise<ProjectSetup & { placeId: string | null }> {
  // Neither read needs the other, so they go together: one round trip on a slow network, not two.
  const [project, crew] = await Promise.all([
    supabase
      .from('projects')
      .select('id, name, address_text, ghanapost_gps, working_days, working_hours_start, working_hours_end, end_date, is_pilot, place_id, place:places(name, region, district)')
      .eq('id', id)
      .single(),
    supabase.rpc('project_crew', { p_project_id: id }),
  ]);
  if (project.error) throw project.error;
  if (crew.error) throw crew.error;
  const p = project.data;
  const rows: ProjectCrewRow[] = crew.data;
  return {
    id: p.id,
    name: p.name,
    area: area(p.place),
    placeId: p.place_id,
    ghanaPost: p.ghanapost_gps,
    address: p.address_text,
    days: workingDaysFrom(p.working_days),
    start: p.working_hours_start.slice(0, 5),
    end: p.working_hours_end.slice(0, 5),
    endDate: p.end_date,
    pilot: p.is_pilot,
    crew: rows.map((row) => ({
      id: row.id,
      // A record whose name was cleared (Decision 4) keeps its place in the list without one.
      name: row.name_given ?? '',
      trade: row.trade_key as TradeKey,
      pay:
        row.pay_basis === 'weekly'
          ? { basis: 'weekly' as const, pesewas: row.weekly_wage_pesewas ?? 0 }
          : { basis: 'daily' as const, pesewas: row.daily_rate_pesewas ?? 0 },
      status: crewStatus(row.status, row.expires_at, now, row.contract_status),
      superseded: row.superseded,
    })),
  };
}

/**
 * Towns and areas whose name holds the search (at least two letters), best matches first: the
 * database's `search_places` ranks the exact name, then names that start with it, then the
 * closest, before its limit of eight, so a short name such as Ho or Wa is always found.
 */
export async function searchPlaces(supabase: AppSupabaseClient, query: string): Promise<PlaceOption[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const { data, error } = await supabase.rpc('search_places', { p_query: q });
  if (error) throw error;
  // The generated types call the district non-null; a place without one has null.
  return data.map((row) => ({ id: row.id, name: row.name, region: row.region, district: (row.district as string | null) ?? null }));
}

export function useMyProjects(userId: string | null) {
  return useQuery({
    queryKey: projectsKey(userId),
    queryFn: () => fetchMyProjects(getSupabase(), userId as string),
    enabled: userId !== null,
    retry: 1,
  });
}

/** The client's project screen in one read (project_overview): the day it shows, setup, who's on site, photos by spot and the week. */
export async function fetchProjectOverview(supabase: AppSupabaseClient, id: string): Promise<ProjectOverviewData> {
  const { data, error } = await supabase.rpc('project_overview', { p_project_id: id, p_ghana_date: null as unknown as string });
  if (error) throw error;
  return projectOverviewSchema.parse(data);
}

export function useProjectOverview(id: string) {
  return useQuery({ queryKey: projectOverviewKey(id), queryFn: () => fetchProjectOverview(getSupabase(), id), retry: 1 });
}

/** One spot, day by day (spot_days), the latest page first; each earlier page goes on from the first day read. */
export function useSpotDays(spotId: string) {
  return useInfiniteQuery({
    queryKey: spotDaysKey(spotId),
    queryFn: ({ pageParam }) => fetchSpotDays(getSupabase(), spotId, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (last: SpotDaysPage) => (last.earlier ? last.days[0]?.day : undefined),
    retry: 1,
  });
}

/** The site pin as the client checks it (site_pin_review). */
export function usePinReview(id: string) {
  return useQuery({ queryKey: pinReviewKey(id), queryFn: () => fetchPinReview(getSupabase(), id), retry: 1 });
}

/**
 * The person's role in the organisation a project belongs to (combined slice 1), which decides what
 * its screens offer them; null when they aren't on its team.
 */
export async function fetchProjectRole(supabase: AppSupabaseClient, id: string, userId: string): Promise<OrgRole | null> {
  const project = await supabase.from('projects').select('org_id').eq('id', id).single();
  if (project.error) throw project.error;
  const member = await supabase
    .from('org_members')
    .select('role')
    .eq('org_id', project.data.org_id)
    .eq('profile_id', userId)
    .eq('status', 'active')
    .maybeSingle();
  if (member.error) throw member.error;
  return member.data?.role ?? null;
}

export function useProjectRole(id: string, userId: string | null) {
  return useQuery({
    queryKey: projectRoleKey(id, userId),
    queryFn: () => fetchProjectRole(getSupabase(), id, userId as string),
    enabled: userId !== null,
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });
}

export function useProjectSetup(id: string) {
  return useQuery({ queryKey: projectKey(id), queryFn: () => fetchProjectSetup(getSupabase(), id), retry: 1 });
}

export function usePlaceSearch(query: string) {
  const q = query.trim();
  return useQuery({
    queryKey: ['places', q.toLowerCase()],
    queryFn: () => searchPlaces(getSupabase(), q),
    enabled: q.length >= 2,
    staleTime: Infinity,
    retry: 1,
  });
}

/**
 * Makes a project with the id the form made, so a retry after a lost answer is a replay (section 3).
 * A team member names their team's organisation; without one, the person's own is used, or made on
 * their first project.
 */
export function useCreateProject(userId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, value, orgId }: { id: string; value: ProjectValue; orgId?: string }) => {
      // create_project_v2 takes the end date (PLAN.md rule 7: create_project stays for the app in the field).
      const { data, error } = await getSupabase().rpc('create_project_v2', {
        p_id: id,
        p_name: value.name,
        p_place_id: value.placeId ?? sqlNull,
        p_address_text: value.addressText ?? sqlNull,
        p_ghanapost_gps: value.ghanapostGps ?? sqlNull,
        p_working_days: value.workingDays,
        p_working_hours_start: value.start,
        p_working_hours_end: value.end,
        p_start_date: sqlNull,
        p_your_name: value.yourName ?? undefined,
        p_end_date: value.endDate ?? undefined,
        p_org_id: orgId,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: projectsKey(userId) });
      // A name given here is now the profile's.
      await queryClient.invalidateQueries({ queryKey: accountKey(userId) });
    },
  });
}

export function useUpdateProject(id: string, userId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (value: ProjectValue) => {
      // update_project_v2 always sends the end date: leaving it out can't clear one by accident.
      const { data, error } = await getSupabase().rpc('update_project_v2', {
        p_id: id,
        p_name: value.name,
        p_place_id: value.placeId ?? sqlNull,
        p_address_text: value.addressText ?? sqlNull,
        p_ghanapost_gps: value.ghanapostGps ?? sqlNull,
        p_working_days: value.workingDays,
        p_working_hours_start: value.start,
        p_working_hours_end: value.end,
        p_start_date: sqlNull,
        p_end_date: value.endDate ?? sqlNull,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: projectKey(id) });
      await queryClient.invalidateQueries({ queryKey: projectsKey(userId) });
    },
  });
}
