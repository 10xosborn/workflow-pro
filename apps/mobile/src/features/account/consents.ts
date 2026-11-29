import type { AppSupabaseClient } from '@/lib/supabase';

// Consent to what the site record captures (PLAN.md sections 4.1 and 14; SR-39): the phone's
// location at check-in, and site photos. Each acceptance is its own row in `consents`, so consent
// given again after a withdrawal adds a row; withdrawing goes through withdraw_consent(), which
// tells the clients the worker works for. Withdrawing stops new check-ins or photos only: the
// contracts carry on, and what's on the record stays for its retention period.

export const captureConsentKinds = { location: 'location_at_check_in', photos: 'site_photos' } as const;
export type CaptureConsent = keyof typeof captureConsentKinds;

/** The version of the consent wording the app shows: a draft until the owner approves it, before P5. */
export const captureConsentVersion = 1;

export type ConsentState = {
  on: boolean;
  /**
   * Given at some point, whether on now or withdrawn since. A first check-in asks for consent in
   * the app; once it has been withdrawn, the check-in points to the consent settings instead.
   */
  given: boolean;
};

export type Consents = Record<CaptureConsent, ConsentState>;

type ConsentRow = { kind: string; withdrawn_at: string | null };

export function consentsOf(rows: readonly ConsentRow[]): Consents {
  const stateOf = (kind: string): ConsentState => {
    const mine = rows.filter((row) => row.kind === kind);
    return { on: mine.some((row) => row.withdrawn_at === null), given: mine.length > 0 };
  };
  return { location: stateOf(captureConsentKinds.location), photos: stateOf(captureConsentKinds.photos) };
}

export async function fetchConsents(supabase: AppSupabaseClient, userId: string): Promise<Consents> {
  const { data, error } = await supabase
    .from('consents')
    .select('kind, withdrawn_at')
    .eq('profile_id', userId)
    .in('kind', [captureConsentKinds.location, captureConsentKinds.photos]);
  if (error) throw error;
  return consentsOf(data);
}

export async function giveConsent(supabase: AppSupabaseClient, userId: string, consent: CaptureConsent): Promise<void> {
  const { error } = await supabase.from('consents').insert({ profile_id: userId, kind: captureConsentKinds[consent], version: captureConsentVersion });
  // 23505: already on, from an earlier try whose answer was lost.
  if (error && error.code !== '23505') throw error;
}

export async function withdrawConsent(supabase: AppSupabaseClient, consent: CaptureConsent): Promise<void> {
  const { error } = await supabase.rpc('withdraw_consent', { p_kind: captureConsentKinds[consent] });
  if (error) throw error;
}
