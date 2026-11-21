// The phone's clock anchor (PLAN.md section 9.2; CEO-17; P3 build sheet, step 5): the server's
// time, with the phone's own clock and uptime at that moment, from the app's last successful server
// call. The app takes one on start, on returning to the front and before each online check-in, and
// keeps it on the phone; every capture carries the anchor it holds, even one from before a restart,
// because the server sees the restart from the uptimes and stores none (P3 step 3).
import type { OutboxClient, PhoneClock } from './transport';

export type Anchor = { serverAt: string; deviceAt: string; uptimeMs: number };

export type AnchorStore = { read(): Promise<string | null>; write(value: string): Promise<void> };

/**
 * Asks the server for its time and keeps it with the phone's clock and uptime. Both are read before
 * and after the call and their midpoints kept, so a slow network moves the anchor by half its delay
 * at most. Answers null, keeping the last anchor, when the server can't be reached.
 */
export async function takeAnchor(client: OutboxClient, clock: PhoneClock, store: AnchorStore): Promise<Anchor | null> {
  try {
    const before = { at: clock.deviceNow().getTime(), uptime: await clock.uptimeMs() };
    const { data, error } = await client.rpc('server_time', {});
    const after = { at: clock.deviceNow().getTime(), uptime: await clock.uptimeMs() };
    const serverAt = typeof data === 'string' ? new Date(data) : null;
    if (error || serverAt === null || Number.isNaN(serverAt.getTime())) return null;
    const anchor: Anchor = {
      serverAt: serverAt.toISOString(),
      deviceAt: new Date(Math.round((before.at + after.at) / 2)).toISOString(),
      uptimeMs: Math.round((before.uptime + after.uptime) / 2),
    };
    await store.write(JSON.stringify(anchor));
    return anchor;
  } catch {
    return null;
  }
}

const isInstant = (value: unknown) => typeof value === 'string' && !Number.isNaN(new Date(value).getTime());

/** The anchor kept on the phone, or none when there's none or it can't be read. */
export async function savedAnchor(store: AnchorStore): Promise<Anchor | null> {
  try {
    const raw = await store.read();
    if (raw === null) return null;
    const value = JSON.parse(raw) as Partial<Anchor>;
    if (!isInstant(value.serverAt) || !isInstant(value.deviceAt) || typeof value.uptimeMs !== 'number' || value.uptimeMs < 0) return null;
    return { serverAt: value.serverAt as string, deviceAt: value.deviceAt as string, uptimeMs: value.uptimeMs };
  } catch {
    return null;
  }
}

/** A capture's anchor, as record_check_in and begin_photo take it; all null with none. */
export function anchorArgs(anchor: Anchor | null) {
  return {
    p_anchor_server_at: anchor?.serverAt ?? null,
    p_anchor_device_at: anchor?.deviceAt ?? null,
    p_anchor_uptime_ms: anchor?.uptimeMs ?? null,
  };
}
