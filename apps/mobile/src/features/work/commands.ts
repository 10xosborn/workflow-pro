// The site lead's commands that need signal (PLAN.md section 12: the outbox queues only check-ins,
// check-outs and photos): called at once, and an answer with an error throws it, so the screen can
// word it with failureKey.
import { supabaseOutboxClient } from '@/features/outbox/transport';
import { getSupabase } from '@/lib/supabase';

/**
 * Calls a command by name. The untyped client takes what the generated types can't say, such as
 * record_failed_pin_capture's null accuracy when the phone read nothing at all.
 */
export async function command(fn: string, args: Record<string, unknown>): Promise<void> {
  const { error } = await supabaseOutboxClient(getSupabase()).rpc(fn, args);
  if (error) throw error;
}
