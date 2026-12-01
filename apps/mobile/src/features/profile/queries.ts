import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isJobType, isMeterField, isWorkerLanguage, workingDaysFrom, workingDaysMask } from '@workflow-pro/shared';
import { randomUUID } from 'expo-crypto';
import { z } from 'zod';

import { accountKey } from '@/features/account/queries';
import { getSupabase, type AppSupabaseClient } from '@/lib/supabase';

import { portraitPath } from './portrait';
import { portraitBytes } from './portrait-file';
import {
  availabilityColumns,
  tradeWrites,
  type AboutValues,
  type Availability,
  type AvailabilityValues,
  type HistoryEntry,
  type SkillRef,
  type TradeRef,
  type TradeValues,
  type WorkerCard,
  type WorkerProfile,
} from './worker-profile';

/** What happens to the portrait when About you is saved. */
export type PortraitChange = { kind: 'keep' } | { kind: 'new'; uri: string } | { kind: 'remove' };

export const workerProfileKey = (userId: string | null) => ['worker-profile', userId] as const;
export const tradesKey = ['trades'] as const;
export const skillsKey = (userId: string | null) => ['skills', userId] as const;

// The card's two lists, as refresh_worker() writes them.
const cardTrades = z.array(z.object({ trade_id: z.string(), name_key: z.string(), primary: z.boolean() }));
const cardSkills = z.array(z.object({ skill_id: z.string(), name_key: z.string().nullable(), custom_name: z.string().nullable() }));

const fail = (error: unknown) => {
  if (error) throw error;
};

/** The worker's own profile in one go: their profile row, profile, trades, skills, history and card. */
export async function fetchWorkerProfile(supabase: AppSupabaseClient, userId: string): Promise<WorkerProfile> {
  const [profile, worker, trades, skills, history, card] = await Promise.all([
    supabase
      .from('profiles')
      .select('full_name, phone_e164, email, portrait_path, languages, area:places!profiles_area_place_id_fkey(id, name, region, district)')
      .eq('id', userId)
      .single(),
    supabase.from('worker_profiles').select('*').eq('profile_id', userId).maybeSingle(),
    supabase.from('worker_trades').select('trade_id, is_primary').eq('worker_id', userId).order('created_at'),
    supabase.from('worker_skills').select('skill_id').eq('worker_id', userId).order('created_at'),
    supabase.from('work_history').select('id, role, company_or_project, years, town').eq('worker_id', userId).order('created_at'),
    supabase.from('worker_cards').select('*').eq('worker_id', userId).maybeSingle(),
  ]);
  [profile, worker, trades, skills, history, card].forEach((answer) => fail(answer.error));
  const p = profile.data!;
  const w = worker.data;
  const c = card.data;
  const availability: Availability =
    w?.availability === 'busy_until' && w.busy_until ? { kind: 'busy_until', until: w.busy_until } : { kind: 'available_now' };
  const workerCard: WorkerCard | null = c
    ? {
        fullName: c.full_name,
        portraitPath: c.portrait_path,
        areaLabel: c.area_label,
        trades: cardTrades.parse(c.trades).map((trade) => ({ tradeId: trade.trade_id, nameKey: trade.name_key, primary: trade.primary })),
        skills: cardSkills.parse(c.skills).map((skill) => ({ skillId: skill.skill_id, nameKey: skill.name_key, customName: skill.custom_name })),
        yearsExperience: c.years_experience,
        languages: c.languages.filter(isWorkerLanguage),
        completedContracts: c.completed_contracts,
        published: c.published,
      }
    : null;
  return {
    name: p.full_name,
    phone: p.phone_e164,
    email: p.email,
    area: p.area ? { id: p.area.id, name: p.area.name, region: p.area.region, district: p.area.district } : null,
    portraitPath: p.portrait_path,
    languages: p.languages.filter(isWorkerLanguage),
    started: w !== null,
    yearsExperience: w?.years_experience ?? null,
    jobTypes: (w?.job_types ?? []).filter(isJobType),
    workingDays: workingDaysFrom(w?.working_days ?? 0),
    dailyPesewas: w?.expected_daily_pesewas ?? null,
    monthlyPesewas: w?.expected_monthly_pesewas ?? null,
    travelRadiusKm: w?.travel_radius_km ?? null,
    availableFrom: w?.available_from ?? null,
    availability,
    notes: w?.notes ?? null,
    publishedAt: w?.published_at ?? null,
    // Before the profile row, everything is missing but the name sign-in gave.
    completenessPct: w?.completeness_pct ?? 0,
    missing: (w?.missing ?? []).filter(isMeterField),
    primaryTradeId: trades.data!.find((trade) => trade.is_primary)?.trade_id ?? null,
    otherTradeIds: trades.data!.filter((trade) => !trade.is_primary).map((trade) => trade.trade_id),
    skillIds: skills.data!.map((skill) => skill.skill_id),
    history: history.data!.map((row): HistoryEntry => ({ id: row.id, role: row.role, company: row.company_or_project, years: row.years, town: row.town })),
    card: workerCard,
  };
}

export async function fetchTrades(supabase: AppSupabaseClient): Promise<TradeRef[]> {
  const { data, error } = await supabase.from('trades').select('id, slug, name_key, glyph_key').eq('active', true).order('sort');
  fail(error);
  return data!.map((row) => ({ id: row.id, slug: row.slug, nameKey: row.name_key, glyphKey: row.glyph_key }));
}

/** Each trade's list, and the worker's own skills: those waiting for review are theirs alone (RLS). */
export async function fetchSkills(supabase: AppSupabaseClient): Promise<SkillRef[]> {
  const { data, error } = await supabase
    .from('skills')
    .select('id, trade_id, name_key, custom_name, moderation_status')
    .order('sort', { nullsFirst: false })
    .order('custom_name');
  fail(error);
  return data!
    .filter((row) => row.moderation_status !== 'rejected')
    .map((row) => ({ id: row.id, tradeId: row.trade_id, nameKey: row.name_key, customName: row.custom_name, waiting: row.moderation_status === 'pending' }));
}

export function useWorkerProfile(userId: string | null) {
  return useQuery({
    queryKey: workerProfileKey(userId),
    queryFn: () => fetchWorkerProfile(getSupabase(), userId as string),
    enabled: userId !== null,
    retry: 1,
  });
}

export function useTrades() {
  return useQuery({ queryKey: tradesKey, queryFn: () => fetchTrades(getSupabase()), staleTime: Infinity, retry: 1 });
}

export function useSkills(userId: string | null) {
  return useQuery({ queryKey: skillsKey(userId), queryFn: () => fetchSkills(getSupabase()), enabled: userId !== null, retry: 1 });
}

/** A signed link to a portrait in the private bucket, good for an hour; null without one. */
export function usePortraitUrl(path: string | null) {
  return useQuery({
    queryKey: ['portrait-url', path],
    queryFn: async () => {
      const { data, error } = await getSupabase().storage.from('portraits').createSignedUrl(path as string, 3600);
      fail(error);
      return data!.signedUrl;
    },
    enabled: path !== null,
    staleTime: 50 * 60 * 1000,
    retry: 1,
  });
}

/**
 * Reads the profile again after a save, whether it worked or not: a save of several writes that
 * fails part-way has changed some rows, and the next try works out its writes from what the server
 * holds, never from the copy taken before it. `skills` also reads the skills list, which a trade
 * save changes when it takes a waiting custom skill off the profile.
 */
function useRefresh(userId: string, { skills = false }: { skills?: boolean } = {}) {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: workerProfileKey(userId) }),
      queryClient.invalidateQueries({ queryKey: accountKey(userId) }),
      skills ? queryClient.invalidateQueries({ queryKey: skillsKey(userId) }) : undefined,
    ]);
}

/**
 * Step 1, About you: the profile row is started, a new portrait uploaded into the worker's own
 * folder and named on the profile, and the name and area saved. A new email goes to Auth, which
 * sends a code to confirm it (`sentTo`); the profile shows it once confirmed.
 */
export function useSaveAbout(userId: string) {
  const refresh = useRefresh(userId);
  return useMutation({
    mutationFn: async ({ values, portrait, savedEmail, started }: { values: AboutValues; portrait: PortraitChange; savedEmail: string | null; started: boolean }) => {
      const supabase = getSupabase();
      // The profile row starts with the first save; an edit from the Profile tab leaves it be.
      if (!started) {
        const start = await supabase.from('worker_profiles').insert({ profile_id: userId });
        // 23505: already started, by an earlier save whose answer was lost.
        if (start.error && start.error.code !== '23505') throw start.error;
      }
      // A new portrait's file goes up first, so the profile only ever names one that's there.
      let path: string | null | undefined;
      if (portrait.kind === 'new') {
        path = portraitPath(userId, randomUUID());
        const upload = await supabase.storage.from('portraits').upload(path, await portraitBytes(portrait.uri), { contentType: 'image/jpeg', upsert: false });
        fail(upload.error);
      } else if (portrait.kind === 'remove') {
        path = null;
      }
      const update = await supabase
        .from('profiles')
        .update({ full_name: values.name.trim(), area_place_id: values.place?.id ?? null, ...(path === undefined ? {} : { portrait_path: path }) })
        .eq('id', userId);
      fail(update.error);
      const email = values.email.trim().toLowerCase();
      if (email === '' || email === savedEmail) return { sentTo: null };
      const change = await supabase.auth.updateUser({ email });
      fail(change.error);
      return { sentTo: email };
    },
    onSettled: () => refresh(),
  });
}

/** The code Auth sent to a new email; once it's right, sign-in's trigger copies the email to the profile. */
export function useConfirmEmail(userId: string) {
  const refresh = useRefresh(userId);
  return useMutation({
    mutationFn: async ({ email, code }: { email: string; code: string }) => {
      const { error } = await getSupabase().auth.verifyOtp({ email, token: code, type: 'email_change' });
      fail(error);
    },
    onSettled: () => refresh(),
  });
}

/** Step 2, Trade and skills: the trades and skills in the order the database accepts, then the years and languages. */
export function useSaveTrade(userId: string) {
  const refresh = useRefresh(userId, { skills: true });
  return useMutation({
    mutationFn: async ({ saved, values }: { saved: WorkerProfile; values: TradeValues }) => {
      const supabase = getSupabase();
      const writes = tradeWrites(saved, values);
      if (writes.removeTrades.length > 0) fail((await supabase.from('worker_trades').delete().eq('worker_id', userId).in('trade_id', writes.removeTrades)).error);
      if (writes.demote) fail((await supabase.from('worker_trades').update({ is_primary: false }).eq('worker_id', userId).eq('trade_id', writes.demote)).error);
      if (writes.promote) fail((await supabase.from('worker_trades').update({ is_primary: true }).eq('worker_id', userId).eq('trade_id', writes.promote)).error);
      if (writes.addTrades.length > 0) {
        fail((await supabase.from('worker_trades').insert(writes.addTrades.map((trade) => ({ worker_id: userId, trade_id: trade.tradeId, is_primary: trade.primary })))).error);
      }
      if (writes.removeSkills.length > 0) fail((await supabase.from('worker_skills').delete().eq('worker_id', userId).in('skill_id', writes.removeSkills)).error);
      if (writes.addSkills.length > 0) fail((await supabase.from('worker_skills').insert(writes.addSkills.map((id) => ({ worker_id: userId, skill_id: id })))).error);
      const years = values.years.trim() === '' ? null : Number(values.years.trim());
      fail((await supabase.from('worker_profiles').update({ years_experience: years }).eq('profile_id', userId)).error);
      fail((await supabase.from('profiles').update({ languages: values.languages }).eq('id', userId)).error);
    },
    onSettled: () => refresh(),
  });
}

/** A skill of the worker's own for one of their trades, waiting for review (add_custom_skill). */
export function useAddCustomSkill(userId: string) {
  const refresh = useRefresh(userId, { skills: true });
  return useMutation({
    mutationFn: async ({ tradeId, name }: { tradeId: string; name: string }) => {
      const { data, error } = await getSupabase().rpc('add_custom_skill', { p_trade_id: tradeId, p_name: name });
      fail(error);
      return data!;
    },
    onSettled: () => refresh(),
  });
}

export function useAddHistory(userId: string) {
  const refresh = useRefresh(userId);
  return useMutation({
    mutationFn: async (entry: Omit<HistoryEntry, 'id'>) => {
      const { error } = await getSupabase()
        .from('work_history')
        .insert({ worker_id: userId, role: entry.role, company_or_project: entry.company, years: entry.years, town: entry.town });
      fail(error);
    },
    onSettled: () => refresh(),
  });
}

export function useRemoveHistory(userId: string) {
  const refresh = useRefresh(userId);
  return useMutation({
    mutationFn: async (id: string) => fail((await getSupabase().from('work_history').delete().eq('id', id).eq('worker_id', userId)).error),
    onSettled: () => refresh(),
  });
}

/** Step 3, Availability: days, job types, the expected pay, the radius, the start date and notes. */
export function useSaveAvailability(userId: string) {
  const refresh = useRefresh(userId);
  return useMutation({
    mutationFn: async (values: AvailabilityValues) => {
      const { error } = await getSupabase()
        .from('worker_profiles')
        .update({ working_days: workingDaysMask(values.days), job_types: values.jobTypes, ...availabilityColumns(values) })
        .eq('profile_id', userId);
      fail(error);
    },
    onSettled: () => refresh(),
  });
}

export function usePublish(userId: string) {
  const refresh = useRefresh(userId);
  return useMutation({
    mutationFn: async () => fail((await getSupabase().rpc('publish_worker_profile')).error),
    onSettled: () => refresh(),
  });
}

export function useUnpublish(userId: string) {
  const refresh = useRefresh(userId);
  return useMutation({
    mutationFn: async () => fail((await getSupabase().rpc('unpublish_worker_profile')).error),
    onSettled: () => refresh(),
  });
}

/** "Available now", or "Busy until" a day (set_availability). */
export function useSetAvailability(userId: string) {
  const refresh = useRefresh(userId);
  return useMutation({
    mutationFn: async (availability: Availability) => {
      const { error } = await getSupabase().rpc('set_availability', {
        p_availability: availability.kind,
        p_busy_until: availability.kind === 'busy_until' ? availability.until : (null as unknown as string),
      });
      fail(error);
    },
    onSettled: () => refresh(),
  });
}
