import { z } from 'zod';

// Whole metres, from a few to a few kilometres: the limits a check-in is judged against.
const metres = (min: number, max: number) => z.int().min(min).max(max);

/**
 * Each adjustable value's rule (PLAN.md section 4.2; P3 build sheet, step 1). The database keeps the
 * values in `settings`, seeded by supabase/migrations/20261121090000_settings_audit_holidays.sql; the
 * admin command that changes one (slice 1.11) checks the new value here first, so a value can't
 * leave its range. Until then values change by migration, and a test checks every seeded value.
 */
export const settingSchemas = {
  /** A new project's geofence, and a pilot project's (section 4.3). */
  geofence_m_default: metres(20, 2000),
  geofence_m_pilot: metres(20, 2000),
  /** The worst accuracy a check-in may have and still be judged on distance (section 9.2). */
  accuracy_threshold_m: metres(5, 500),
  /** How much a pin placed by hand widens the geofence, by how it was placed (section 5.10). */
  pin_accuracy_map_m: metres(0, 500),
  pin_accuracy_ghanapost_m: metres(0, 500),
  /** Phone models whose fix time is checked (section 9.2); empty turns the check off. */
  fix_time_models: z.array(z.string().trim().min(1).max(80)).max(200),
  /** "Far from the site": from a point placed by hand, and from a town's or an area's centre (section 9.2). */
  far_from_site_m: metres(100, 50_000),
  far_from_site_place_m: metres(100, 50_000),
  /**
   * The lenient first week (SR-70; the owner's answer P3-2): its first day (null: the first pilot
   * contract's start date), its length, and the labels it measures against.
   */
  lenient_week_start: z.iso.date().nullable(),
  lenient_week_days: z.int().min(1).max(28),
  lenient_label_geofence_m: metres(20, 2000),
  lenient_label_accuracy_m: metres(5, 500),
  /**
   * Whether ID documents may be uploaded (slice 1.3; the owner's answer of 1 Dec 2026): off until the
   * privacy notice is approved and the company is registered or has the lawyer's written view.
   */
  id_uploads_open: z.boolean(),
  /** How many days an ID image is kept after the admin's decision (the owner's answer of 1 Dec 2026). */
  id_image_retention_days: z.int().min(1).max(3650),
  /** How many days a team invite waits for its answer (combined slice 1, part 2). */
  org_invite_days: z.int().min(1).max(30),
} as const;

export type SettingKey = keyof typeof settingSchemas;

export const settingKeys = Object.keys(settingSchemas) as SettingKey[];

export function isSettingKey(key: string): key is SettingKey {
  return Object.hasOwn(settingSchemas, key);
}

/** A value for `key` checked against its rule: the parsed value, or the problem to show. */
export function checkSetting(key: SettingKey, value: unknown): { ok: true; value: unknown } | { ok: false; problem: string } {
  const result = settingSchemas[key].safeParse(value);
  return result.success ? { ok: true, value: result.data } : { ok: false, problem: result.error.issues[0]?.message ?? 'invalid' };
}
