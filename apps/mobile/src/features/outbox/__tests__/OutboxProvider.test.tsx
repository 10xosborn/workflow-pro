import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, userEvent, waitFor } from '@testing-library/react-native';
import { Pressable, Text } from 'react-native';

import type { AnchorStore } from '../anchor';
import { memoryStore } from '../outbox';
import { OutboxProvider, sessionWaitMs, useOutbox, type OutboxDeps } from '../OutboxProvider';
import type { OutboxClient, RpcAnswer } from '../transport';

// The connection as expo-network gives it, which a test can drop and bring back.
const mockNetwork = { state: { isConnected: true, isInternetReachable: true }, listeners: new Set<() => void>() };
jest.mock('expo-network', () => {
  const { useSyncExternalStore } = jest.requireActual<typeof import('react')>('react');
  const subscribe = (listener: () => void) => {
    mockNetwork.listeners.add(listener);
    return () => void mockNetwork.listeners.delete(listener);
  };
  return { useNetworkState: () => useSyncExternalStore(subscribe, () => mockNetwork.state) };
});
function setNetwork(connected: boolean) {
  mockNetwork.state = { isConnected: connected, isInternetReachable: connected };
  mockNetwork.listeners.forEach((listener) => listener());
}
// The tests pass their own client; the app's isn't made.
jest.mock('@/lib/supabase', () => ({ getSupabase: () => ({}) }));

let answers: Record<string, RpcAnswer> = {};
const calls: string[] = [];
const client: OutboxClient = {
  rpc: (fn) => {
    calls.push(fn);
    return Promise.resolve(answers[fn] ?? { data: null, error: null });
  },
  upload: () => Promise.resolve({ error: null }),
};

function deps(): OutboxDeps {
  let saved: string | null = null;
  const anchors: AnchorStore = {
    read: () => Promise.resolve(saved),
    write: (value) => {
      saved = value;
      return Promise.resolve();
    },
  };
  const store = memoryStore();
  return {
    openStore: () => Promise.resolve(store),
    client: () => client,
    clock: { deviceNow: () => new Date('2026-11-23T07:05:03Z'), uptimeMs: () => Promise.resolve(50_003_000) },
    anchors,
    readFile: () => Promise.resolve(new ArrayBuffer(4)),
    deleteFile: () => Promise.resolve(),
  };
}

function Probe() {
  const outbox = useOutbox();
  return (
    <>
      <Text>{`waiting ${outbox.waiting.length}`}</Text>
      <Text>{outbox.anchor ? `anchor ${outbox.anchor.serverAt}` : 'no anchor'}</Text>
      <Pressable
        accessibilityRole="button"
        onPress={() => void outbox.save({ id: 'ci-1', kind: 'check_in', contractId: 'contract-1', createdAt: Date.now(), args: { p_id: 'ci-1' }, needs: null })}
      >
        <Text>Save a check-in</Text>
      </Pressable>
    </>
  );
}

function app(queryClient: QueryClient) {
  return (
    <QueryClientProvider client={queryClient}>
      <OutboxProvider userId="worker-1" deps={deps()}>
        <Probe />
      </OutboxProvider>
    </QueryClientProvider>
  );
}

describe('the outbox at work', () => {
  beforeEach(() => {
    answers = { server_time: { data: '2026-11-23T07:00:00+00:00', error: null } };
    calls.length = 0;
  });

  it('takes the clock anchor once signed in', async () => {
    await render(app(new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } })));
    expect(await screen.findByText('anchor 2026-11-23T07:00:00.000Z')).toBeOnTheScreen();
    expect(calls).toContain('server_time');
  });

  it('sends a saved check-in at once, and the contract screens refresh', async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
    const refreshed = jest.spyOn(queryClient, 'invalidateQueries');
    answers.record_check_in = { data: [{ id: 'ci-1' }], error: null };
    await render(app(queryClient));
    await screen.findByText('anchor 2026-11-23T07:00:00.000Z');
    await userEvent.setup().press(screen.getByRole('button', { name: 'Save a check-in' }));
    await waitFor(() => expect(calls).toContain('record_check_in'));
    await waitFor(() => expect(refreshed).toHaveBeenCalledWith({ queryKey: ['contract-overview'] }));
    expect(await screen.findByText('waiting 0')).toBeOnTheScreen();
  });

  it("keeps a check-in it can't send yet, saved on the phone", async () => {
    answers.record_check_in = { data: null, error: { code: '' } };
    await render(app(new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } })));
    await screen.findByText('anchor 2026-11-23T07:00:00.000Z');
    await userEvent.setup().press(screen.getByRole('button', { name: 'Save a check-in' }));
    await waitFor(() => expect(calls).toContain('record_check_in'));
    expect(await screen.findByText('waiting 1')).toBeOnTheScreen();
  });
});

const withQueries = (children: React.ReactElement) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } })}>{children}</QueryClientProvider>
);

function Forgetting() {
  const outbox = useOutbox();
  return (
    <>
      <Text>{`waiting ${outbox.waiting.length}`}</Text>
      <Pressable
        accessibilityRole="button"
        onPress={() =>
          void outbox.save({ id: 'ph-1', kind: 'photo', contractId: 'contract-1', createdAt: Date.now(), args: { p_id: 'ph-1' }, needs: 'ci-0', file: 'file:///ph-1.jpg' })
        }
      >
        <Text>Save a photo</Text>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={() => void outbox.forget()}>
        <Text>Forget</Text>
      </Pressable>
    </>
  );
}

describe('the outbox after the review of 24 Nov 2026', () => {
  beforeEach(() => {
    answers = { server_time: { data: '2026-11-23T07:00:00+00:00', error: null } };
    calls.length = 0;
  });

  it('sends nothing while the session belongs to another account', async () => {
    const someoneElse: OutboxDeps = { ...deps(), sessionUserId: () => Promise.resolve('worker-2') };
    await render(withQueries(<OutboxProvider userId="worker-1" deps={someoneElse}><Probe /></OutboxProvider>));
    await userEvent.setup().press(await screen.findByRole('button', { name: 'Save a check-in' }));
    expect(await screen.findByText('waiting 1')).toBeOnTheScreen();
    expect(calls).not.toContain('record_check_in');
  });

  it("forgets the account's captures and their photo files, as deleting the account does", async () => {
    answers.begin_photo = { data: null, error: { code: '40001' } };
    const deleted: string[] = [];
    const given: OutboxDeps = {
      ...deps(),
      deleteFile: (uri) => {
        deleted.push(uri);
        return Promise.resolve();
      },
    };
    await render(withQueries(<OutboxProvider userId="worker-1" deps={given}><Forgetting /></OutboxProvider>));
    const user = userEvent.setup();
    await user.press(await screen.findByRole('button', { name: 'Save a photo' }));
    expect(await screen.findByText('waiting 1')).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Forget' }));
    expect(await screen.findByText('waiting 0')).toBeOnTheScreen();
    expect(deleted).toEqual(['file:///ph-1.jpg']);
  });
});

describe('the outbox after the second review of 24 Nov 2026', () => {
  beforeEach(() => {
    answers = { server_time: { data: '2026-11-23T07:00:00+00:00', error: null } };
    calls.length = 0;
    setNetwork(true);
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  /** A client whose first call to `slowFn` waits until the test answers it. */
  function slowClient(slowFn: string) {
    const slow: { answer: (answer: RpcAnswer) => void; count: number } = { answer: () => {}, count: 0 };
    const fake: OutboxClient = {
      rpc: (fn) => {
        calls.push(fn);
        if (fn === slowFn && ++slow.count === 1) return new Promise<RpcAnswer>((resolve) => (slow.answer = resolve));
        return Promise.resolve(answers[fn] ?? { data: null, error: null });
      },
      upload: () => {
        calls.push('upload');
        return Promise.resolve({ error: null });
      },
    };
    return { fake, slow };
  }

  it('waits for a pass under way before forgetting, so the pass puts nothing back', async () => {
    const { fake, slow } = slowClient('begin_photo');
    const deleted: string[] = [];
    const given: OutboxDeps = {
      ...deps(),
      client: () => fake,
      deleteFile: (uri) => {
        deleted.push(uri);
        return Promise.resolve();
      },
    };
    await render(withQueries(<OutboxProvider userId="worker-1" deps={given}><Forgetting /></OutboxProvider>));
    const user = userEvent.setup();
    await user.press(await screen.findByRole('button', { name: 'Save a photo' }));
    await waitFor(() => expect(calls).toContain('begin_photo'));
    await user.press(screen.getByRole('button', { name: 'Forget' }));
    // The photo's begin answers only now, while its account's captures are being removed.
    await act(async () => slow.answer({ data: [{ storage_path: 'contract-1/ph-1.jpg' }], error: null }));
    expect(await screen.findByText('waiting 0')).toBeOnTheScreen();
    expect(calls).not.toContain('upload');
    expect(deleted).toEqual(['file:///ph-1.jpg']);
  });

  it('keeps the connection coming back while a pass runs, and tries again at once', async () => {
    setNetwork(false);
    const { fake, slow } = slowClient('record_check_in');
    await render(withQueries(<OutboxProvider userId="worker-1" deps={{ ...deps(), client: () => fake }}><Probe /></OutboxProvider>));
    await userEvent.setup().press(await screen.findByRole('button', { name: 'Save a check-in' }));
    await waitFor(() => expect(slow.count).toBe(1));
    // Back online while the check-in is still on its way, which then finds no answer.
    await act(async () => setNetwork(true));
    // The fresh anchor shows once taken, and the pass it asks for comes while the first still runs.
    await screen.findByText('anchor 2026-11-23T07:00:00.000Z');
    await act(async () => slow.answer({ data: null, error: { code: '' } }));
    // Tried again at once, not after the 5-second wait.
    await waitFor(() => expect(slow.count).toBe(2), { timeout: 2_000 });
    expect(await screen.findByText('waiting 0')).toBeOnTheScreen();
  });

  it("looks again 30 seconds after finding the session isn't this account's yet", async () => {
    jest.useFakeTimers();
    let session = 'worker-2';
    const given: OutboxDeps = { ...deps(), sessionUserId: () => Promise.resolve(session) };
    await render(withQueries(<OutboxProvider userId="worker-1" deps={given}><Probe /></OutboxProvider>));
    await userEvent.setup({ advanceTimers: jest.advanceTimersByTime }).press(await screen.findByRole('button', { name: 'Save a check-in' }));
    expect(await screen.findByText('waiting 1')).toBeOnTheScreen();
    expect(calls).not.toContain('record_check_in');
    session = 'worker-1';
    await act(async () => {
      await jest.advanceTimersByTimeAsync(sessionWaitMs);
    });
    await waitFor(() => expect(calls).toContain('record_check_in'));
  });
});
