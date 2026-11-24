import { describe, expect, it, jest } from '@jest/globals';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, waitFor } from '@testing-library/react-native';

import { runInBackground, type BackgroundDeps } from '../background';
import { enqueue, memoryStore, type NewCommand } from '../outbox';
import { OutboxProvider, type OutboxDeps } from '../OutboxProvider';
import type { OutboxClient, RpcAnswer } from '../transport';

jest.mock('expo-network', () => ({ useNetworkState: () => ({ isConnected: false, isInternetReachable: false }) }));
jest.mock('@/lib/supabase', () => ({ getSupabase: () => ({}) }));

const start = Date.parse('2026-11-23T07:05:00Z');
const command = (id: string, kind: NewCommand['kind'], userId = 'worker-1', needs: string | null = null): NewCommand => ({
  id,
  userId,
  kind,
  contractId: 'contract-1',
  createdAt: start,
  args: { p_id: id, p_command_id: id },
  needs,
  file: kind === 'photo' ? `file:///photos/${id}.jpg` : undefined,
});

function server() {
  const calls: string[] = [];
  const client: OutboxClient = {
    rpc: (fn, args) => {
      calls.push(`${fn} ${String(args.p_id)}`);
      return Promise.resolve({ data: fn === 'begin_photo' ? [{ storage_path: 'x.jpg' }] : [], error: null } as RpcAnswer);
    },
    upload: () => {
      calls.push('upload');
      return Promise.resolve({ error: null });
    },
  };
  return { calls, client };
}

describe('the outbox in the background', () => {
  it("sends the signed-in account's check-ins and check-outs, and leaves photos for the app", async () => {
    const store = memoryStore();
    await enqueue(store, command('ci-1', 'check_in'), start);
    await enqueue(store, command('co-1', 'check_out', 'worker-1', 'ci-1'), start);
    await enqueue(store, command('ph-1', 'photo', 'worker-1', 'ci-1'), start);
    await enqueue(store, command('ci-9', 'check_in', 'worker-2'), start);
    const { calls, client } = server();
    const deps: BackgroundDeps = {
      openStore: () => Promise.resolve(store),
      client: () => client,
      clock: { deviceNow: () => new Date(start), uptimeMs: () => Promise.resolve(1_000) },
      readFile: () => Promise.resolve(new ArrayBuffer(4)),
      signedInUser: () => Promise.resolve('worker-1'),
    };

    expect(await runInBackground(deps, start + 60_000)).toEqual({ sent: 2 });
    expect(calls).toEqual(['record_check_in ci-1', 'record_check_out co-1']);
    expect((await store.all()).map((saved) => saved.id).sort()).toEqual(['ci-9', 'ph-1']);
  });

  it('with nobody signed in, sends nothing', async () => {
    const store = memoryStore();
    await enqueue(store, command('ci-1', 'check_in'), start);
    const { calls, client } = server();
    const deps: BackgroundDeps = {
      openStore: () => Promise.resolve(store),
      client: () => client,
      clock: { deviceNow: () => new Date(start), uptimeMs: () => Promise.resolve(1_000) },
      readFile: () => Promise.resolve(new ArrayBuffer(4)),
      signedInUser: () => Promise.resolve(null),
    };
    expect(await runInBackground(deps, start)).toEqual({ sent: 0 });
    expect(calls).toEqual([]);
  });

  it('is started once someone is signed in, and stopped when they sign out', async () => {
    const started = jest.fn(() => Promise.resolve());
    const stopped = jest.fn(() => Promise.resolve());
    const deps: OutboxDeps = {
      openStore: () => Promise.resolve(memoryStore()),
      client: () => server().client,
      clock: { deviceNow: () => new Date(start), uptimeMs: () => Promise.resolve(1_000) },
      anchors: { read: () => Promise.resolve(null), write: () => Promise.resolve() },
      readFile: () => Promise.resolve(new ArrayBuffer(4)),
      deleteFile: () => Promise.resolve(),
      background: { start: started, stop: stopped },
    };
    const { unmount } = await render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } })}>
        <OutboxProvider userId="worker-1" deps={deps}>
          {null}
        </OutboxProvider>
      </QueryClientProvider>,
    );
    await waitFor(() => expect(started).toHaveBeenCalledTimes(1));
    expect(stopped).not.toHaveBeenCalled();
    await unmount();
    expect(stopped).toHaveBeenCalledTimes(1);
  });
});
