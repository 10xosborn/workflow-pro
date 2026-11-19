import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { crewStatus, workingDaysFrom, type ProjectValue } from '@workflow-pro/shared';

import { getSupabase, type AppSupabaseClient } from '@/lib/supabase';

import type { TradeKey } from './client-project';
import { rankPlaces, type PlaceOption } from './project-form';
import type { ProjectSetup } from './project-setup';
import type { ProjectListItem } from './ProjectsScreen';

export const projectsKey = (userId: string | null) => ['projects', userId] as const;
export const projectKey = (id: string) => ['project', id] as const;

// Supabase's generated types make every function argument non-null, but these SQL commands take
// null for an optional field left empty.
const sqlNull = null as unknown as string;

const area = (place: { name: string; region: string } | null) => (place ? { place: place.name, region: place.region } : null);

/** The projects of the organisations the person belongs to (their Projects tab), oldest first. */
export async function fetchMyProjects(supabase: AppSupabaseClient, userId: string): Promise<ProjectListItem[]> {
  const orgs = await supabase.from('org_members').select('org_id').eq('profile_id', userId).eq('status', 'active');
  if (orgs.error) throw orgs.error;
  if (orgs.data.length === 0) return [];
  const { data, error } = await supabase
    .from('projects')
    .select('id, name, place:places(name, region)')
    .in(
      'org_id',
      orgs.data.map((row) => row.org_id),
    )
    .order('created_at');
  if (error) throw error;
  return data.map((row) => ({ id: row.id, name: row.name, area: area(row.place) }));
}

/** One project with its crew records, as the client's setup screen shows it. */
export async function fetchProjectSetup(supabase: AppSupabaseClient, id: string, now = new Date()): Promise<ProjectSetup & { placeId: string | null; placeRegion: string | null }> {
  const project = await supabase
    .from('projects')
    .select('id, name, address_text, ghanapost_gps, working_days, working_hours_start, working_hours_end, is_pilot, place_id, place:places(name, region)')
    .eq('id', id)
    .single();
  if (project.error) throw project.error;
  const crew = await supabase
    .from('crew_invites')
    .select('id, name_given, status, pay_basis, daily_rate_pesewas, weekly_wage_pesewas, expires_at, trade:trades(glyph_key)')
    .eq('project_id', id)
    // In the order they were recorded: a resend moves sent_at, not the person's place in the list.
    .order('created_at');
  if (crew.error) throw crew.error;
  const p = project.data;
  return {
    id: p.id,
    name: p.name,
    area: area(p.place),
    placeId: p.place_id,
    placeRegion: p.place?.region ?? null,
    ghanaPost: p.ghanapost_gps,
    address: p.address_text,
    days: workingDaysFrom(p.working_days),
    start: p.working_hours_start.slice(0, 5),
    end: p.working_hours_end.slice(0, 5),
    pilot: p.is_pilot,
    crew: crew.data.map((row) => ({
      id: row.id,
      // A record whose name was cleared (Decision 4) keeps its place in the list without one.
      name: row.name_given ?? '',
      trade: (row.trade?.glyph_key ?? 'labourer') as TradeKey,
      pay:
        row.pay_basis === 'weekly'
          ? { basis: 'weekly' as const, pesewas: row.weekly_wage_pesewas ?? 0 }
          : { basis: 'daily' as const, pesewas: row.daily_rate_pesewas ?? 0 },
      status: crewStatus(row.status, row.expires_at, now),
    })),
  };
}

/** Towns and areas whose name holds the search, best matches first (at least two letters). */
export async function searchPlaces(supabase: AppSupabaseClient, query: string): Promise<PlaceOption[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  // `%` and `_` are wildcards to ilike; a name never needs them, so they're dropped.
  const safe = q.replace(/[%_\\]/g, '');
  const { data, error } = await supabase.from('places').select('id, name, region').ilike('name', `%${safe}%`).order('name').limit(20);
  if (error) throw error;
  return rankPlaces(data, q).slice(0, 8);
}

export function useMyProjects(userId: string | null) {
  return useQuery({
    queryKey: projectsKey(userId),
    queryFn: () => fetchMyProjects(getSupabase(), userId as string),
    enabled: userId !== null,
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

/** Makes a project with the id the form made, so a retry after a lost answer is a replay (section 3). */
export function useCreateProject(userId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, value }: { id: string; value: ProjectValue }) => {
      const { data, error } = await getSupabase().rpc('create_project', {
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
      });
      if (error) throw error;
      return data;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: projectsKey(userId) });
      // A name given here is now the profile's.
      await queryClient.invalidateQueries({ queryKey: ['account', userId] });
    },
  });
}

export function useUpdateProject(id: string, userId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (value: ProjectValue) => {
      const { data, error } = await getSupabase().rpc('update_project', {
        p_id: id,
        p_name: value.name,
        p_place_id: value.placeId ?? sqlNull,
        p_address_text: value.addressText ?? sqlNull,
        p_ghanapost_gps: value.ghanapostGps ?? sqlNull,
        p_working_days: value.workingDays,
        p_working_hours_start: value.start,
        p_working_hours_end: value.end,
        p_start_date: sqlNull,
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
