// The site pin as the client checks it, from site_pin_review() (PLAN.md section 5.10; DS-17; P3
// build sheet, step 7): the proposal beside the area's point or the GhanaPost code, the distance
// between them, the median accuracy and the nearest place. The map waits for the Maps key.
import { z } from 'zod';

import type { AppSupabaseClient } from '@/lib/supabase';

const place = z.object({ name: z.string(), district: z.string().nullable() });

export const pinReviewSchema = z.object({
  status: z.enum(['none', 'proposed', 'confirmed']),
  version: z.number(),
  accuracy_m: z.number().nullable(),
  method: z.enum(['gps', 'map', 'ghanapost']).nullable(),
  fix_count: z.number().nullable(),
  proposed_at: z.string().nullable(),
  proposed_by: z.string().nullable(),
  /** From the area's point, in whole metres. */
  distance_m: z.number().nullable(),
  area: place.nullable(),
  nearest: place.extend({ distance_m: z.number() }).nullable(),
  ghanapost_gps: z.string().nullable(),
  has_site_lead: z.boolean(),
  capture_failed: z.boolean(),
  /**
   * Where the rest of the crew's recent check-ins cluster, and the pin's distance from it, once there
   * are 3 of them (the owner's answer of 24 Nov 2026): a pin placed away from the site shows here.
   */
  crew_cluster: z.object({ distance_m: z.number(), check_ins: z.number(), people: z.number() }).nullable(),
});

export type PinReview = z.infer<typeof pinReviewSchema>;

export async function fetchPinReview(supabase: AppSupabaseClient, projectId: string): Promise<PinReview> {
  const { data, error } = await supabase.rpc('site_pin_review', { p_project_id: projectId });
  if (error) throw error;
  return pinReviewSchema.parse(data);
}

/** The longest reason the server keeps for rejecting a pin. */
export const pinReasonMax = 500;

/** A distance as people say it: metres under a kilometre, then kilometres to one place. */
export function distanceParts(metres: number): { unit: 'm'; value: number } | { unit: 'km'; value: string } {
  return metres < 1000 ? { unit: 'm', value: Math.round(metres) } : { unit: 'km', value: (metres / 1000).toFixed(1) };
}
