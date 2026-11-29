import { describe, expect, it } from '@jest/globals';

import { anchorArgs, savedAnchor, takeAnchor, type AnchorStore } from '../anchor';
import type { OutboxClient, PhoneClock } from '../transport';

function memory(initial: string | null = null): AnchorStore & { value: () => string | null } {
  let value = initial;
  return {
    read: () => Promise.resolve(value),
    write: (next) => {
      value = next;
      return Promise.resolve();
    },
    value: () => value,
  };
}

/** A phone whose clock and uptime move on by a second each time they're read. */
function ticking(start: string, uptime: number): PhoneClock {
  let reads = 0;
  let uptimeReads = 0;
  return {
    deviceNow: () => new Date(Date.parse(start) + 1000 * reads++),
    uptimeMs: () => Promise.resolve(uptime + 1000 * uptimeReads++),
  };
}

const server = (answer: { data: unknown; error: { code?: string } | null }): OutboxClient => ({
  rpc: () => Promise.resolve(answer),
  upload: () => Promise.resolve({ error: null }),
});

describe('the clock anchor', () => {
  it("keeps the server's time with the phone's clock and uptime at the middle of the call", async () => {
    const store = memory();
    const anchor = await takeAnchor(server({ data: '2026-11-23T07:00:00+00:00', error: null }), ticking('2026-11-23T06:56:00Z', 49_000_000), store);
    expect(anchor).toEqual({ serverAt: '2026-11-23T07:00:00.000Z', deviceAt: '2026-11-23T06:56:00.500Z', uptimeMs: 49_000_500 });
    expect(await savedAnchor(store)).toEqual(anchor);
  });

  it("keeps the last anchor when the server can't be reached", async () => {
    const store = memory(JSON.stringify({ serverAt: '2026-11-22T07:00:00.000Z', deviceAt: '2026-11-22T07:00:00.000Z', uptimeMs: 1000 }));
    const offline: OutboxClient = { rpc: () => Promise.reject(new Error('Network request failed')), upload: () => Promise.resolve({ error: null }) };
    expect(await takeAnchor(offline, ticking('2026-11-23T06:56:00Z', 5), store)).toBeNull();
    expect(await takeAnchor(server({ data: null, error: { code: 'PGRST301' } }), ticking('2026-11-23T06:56:00Z', 5), store)).toBeNull();
    expect((await savedAnchor(store))?.serverAt).toBe('2026-11-22T07:00:00.000Z');
  });

  it("reads no anchor from nothing, or from something it can't trust", async () => {
    expect(await savedAnchor(memory())).toBeNull();
    expect(await savedAnchor(memory('not json'))).toBeNull();
    expect(await savedAnchor(memory(JSON.stringify({ serverAt: 'soon', deviceAt: '2026-11-22T07:00:00Z', uptimeMs: 1 })))).toBeNull();
    expect(await savedAnchor(memory(JSON.stringify({ serverAt: '2026-11-22T07:00:00Z', deviceAt: '2026-11-22T07:00:00Z', uptimeMs: -1 })))).toBeNull();
  });

  it('gives a capture its anchor, or nulls with none', () => {
    expect(anchorArgs({ serverAt: 'a', deviceAt: 'b', uptimeMs: 3 })).toEqual({ p_anchor_server_at: 'a', p_anchor_device_at: 'b', p_anchor_uptime_ms: 3 });
    expect(anchorArgs(null)).toEqual({ p_anchor_server_at: null, p_anchor_device_at: null, p_anchor_uptime_ms: null });
  });
});
