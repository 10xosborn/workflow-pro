// The outbox's calls to the server (PLAN.md sections 3, 9.2 and 12; P3 build sheet, step 5), with
// what changes on each try added as it sends: the phone's clock and uptime at upload. The client,
// the clock and the file reader are passed in, so this is tested without a phone; outbox-native.ts
// gives the real ones.
import type { AppSupabaseClient } from '@/lib/supabase';

import { photoFileMissing, sendResultOf, type SendResult, type Transport } from './outbox';

export type RpcAnswer = { data: unknown; error: { code?: string | null } | null };
/** Storage's answer: `statusCode` 409 for a file already there, 403 for an upload its rules refuse. */
export type UploadAnswer = { error: { status?: number; statusCode?: string } | null };

export type OutboxClient = {
  rpc(fn: string, args: Record<string, unknown>): PromiseLike<RpcAnswer>;
  upload(bucket: string, path: string, body: ArrayBuffer, contentType: string): PromiseLike<UploadAnswer>;
};

export type PhoneClock = { deviceNow(): Date; uptimeMs(): Promise<number> };

const retry: SendResult = { ok: false, retry: true };

export function outboxTransport(client: OutboxClient, clock: PhoneClock, readFile: (uri: string) => Promise<ArrayBuffer>): Transport {
  const uploadTimes = async () => ({ p_device_at_upload: clock.deviceNow().toISOString(), p_uptime_ms_upload: Math.round(await clock.uptimeMs()) });
  const call = async (fn: string, args: Record<string, unknown>): Promise<SendResult> => {
    try {
      const { error } = await client.rpc(fn, args);
      return sendResultOf(error);
    } catch {
      // No signal or a timeout: the call never got an answer.
      return retry;
    }
  };

  return {
    checkIn: async (args) => call('record_check_in', { ...args, ...(await uploadTimes()) }),
    checkOut: (args) => call('record_check_out', args),
    beginPhoto: async (args) => {
      try {
        const { data, error } = await client.rpc('begin_photo', args);
        const result = sendResultOf(error);
        if (!result.ok) return result;
        const row = Array.isArray(data) ? (data[0] as { storage_path?: unknown } | undefined) : undefined;
        return typeof row?.storage_path === 'string' ? { ok: true, path: row.storage_path } : retry;
      } catch {
        return retry;
      }
    },
    uploadPhoto: async (path, file) => {
      let body: ArrayBuffer;
      try {
        body = await readFile(file);
      } catch {
        // The photo's file is no longer on the phone: nothing can send it, so it isn't tried again.
        return { ok: false, retry: false, code: photoFileMissing };
      }
      try {
        const { error } = await client.upload('site-photos', path, body, 'image/jpeg');
        if (!error) return { ok: true };
        const code = error.statusCode ?? (error.status === undefined ? '' : String(error.status));
        if (code === '409') return { ok: true, alreadyExists: true };
        // The photo is no longer waiting for this person's file: it was cleared after 14 days.
        if (code === '403') return { ok: false, retry: false, code: 'photo_missing' };
        return retry;
      } catch {
        return retry;
      }
    },
    // complete_photo takes the photo's id and the upload's own clock and uptime, nothing it was begun with.
    completePhoto: async (args) => call('complete_photo', { p_id: args.p_id, ...(await uploadTimes()) }),
  };
}

/**
 * A spot's reference photo, sent at once by the site lead (sections 5.10 and 9.3; SR-74): begun with
 * begin_reference_photo, its file uploaded, then completed. It needs signal, so it never waits in
 * the outbox (section 12); each step answers as the outbox's do, so the screen can word a refusal.
 * Sending again with the same id after a lost answer finds the photo begun, as the outbox would.
 */
export async function sendReferencePhoto(
  client: OutboxClient,
  clock: PhoneClock,
  readFile: (uri: string) => Promise<ArrayBuffer>,
  args: Record<string, unknown>,
  file: string,
): Promise<SendResult> {
  let path: string;
  try {
    const { data, error } = await client.rpc('begin_reference_photo', args);
    const begun = sendResultOf(error);
    if (!begun.ok) return begun;
    const row = Array.isArray(data) ? (data[0] as { storage_path?: unknown } | undefined) : undefined;
    if (typeof row?.storage_path !== 'string') return retry;
    path = row.storage_path;
  } catch {
    return retry;
  }
  const transport = outboxTransport(client, clock, readFile);
  const uploaded = await transport.uploadPhoto(path, file);
  if (!uploaded.ok) return uploaded;
  return transport.completePhoto({ p_id: args.p_id });
}

/** The app's Supabase client as the outbox calls it. */
export function supabaseOutboxClient(client: AppSupabaseClient): OutboxClient {
  return {
    rpc: (fn, args) => client.rpc(fn as never, args as never) as unknown as PromiseLike<RpcAnswer>,
    upload: (bucket, path, body, contentType) =>
      client.storage.from(bucket).upload(path, body, { contentType, upsert: false }) as unknown as PromiseLike<UploadAnswer>,
  };
}
