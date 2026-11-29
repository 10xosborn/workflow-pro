import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, userEvent, waitFor } from '@testing-library/react-native';

import SendingRoute from '@/app/(app)/sending';
import type { TabItem } from '@/components/TabBar';
import { workerContractStates } from '@/dev/fixtures/worker-contract';
import { AccountScreen } from '@/features/account/AccountScreen';
import { WorkerContractScreen } from '@/features/work/WorkerContractScreen';

import { memoryStore, type QueuedCommand } from '../outbox';
import { OutboxProvider, type OutboxDeps } from '../OutboxProvider';
import { sendingRowOf } from '../sending';
import { SendingScreen } from '../SendingScreen';
import type { RpcAnswer } from '../transport';

const mockRpc = jest.fn<(name: string, args?: Record<string, unknown>) => Promise<RpcAnswer>>();
jest.mock('@/lib/supabase', () => ({ getSupabase: () => ({}) }));
jest.mock('@/lib/use-online', () => ({ useOnline: () => true }));
jest.mock('expo-network', () => ({ useNetworkState: () => ({ isConnected: true, isInternetReachable: true }) }));
// The sending list opens only with a session, the outbox's own account's.
jest.mock('@/lib/session', () => ({ useSession: () => ({ status: 'signed_in', session: { user: { id: 'worker-1' } } }) }));
jest.mock('expo-router', () => ({ useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {}, canGoBack: () => true }) }));

// Kofi's phone on Monday 23 November: a check-in the server refused, its photo moved with it, and a
// check-out still waiting.
const command = (id: string, kind: QueuedCommand['kind'], at: string, changes: Partial<QueuedCommand> = {}): QueuedCommand => ({
  id,
  userId: 'worker-1',
  kind,
  createdAt: Date.parse(at),
  expiresAt: Date.parse(at) + 14 * 86_400_000,
  args: { p_id: id },
  needs: null,
  attempts: 1,
  nextAttemptAt: 0,
  ...changes,
});
const refused = command('ci-1', 'check_in', '2026-11-23T07:12:00Z', { notAccepted: { reason: { kind: 'refused', code: 'contract_not_live' }, at: 0 } });
const itsPhoto = command('ph-1', 'photo', '2026-11-23T07:40:00Z', { needs: 'ci-1', file: 'file:///photos/ph-1.jpg', notAccepted: { reason: { kind: 'needs', id: 'ci-1' }, at: 0 } });
const stale = command('ph-0', 'photo', '2026-11-05T09:00:00Z', { file: 'file:///photos/ph-0.jpg', notAccepted: { reason: { kind: 'expired' }, at: 0 } });
const waiting = command('co-1', 'check_out', '2026-11-23T16:30:00Z', { args: { p_id: 'ci-9', p_command_id: 'co-1' } });

describe('the sending list', () => {
  it('words each reason: the refusal, 14 days unsent, or its check-in not accepted', () => {
    expect(sendingRowOf(refused).why).toEqual({ kind: 'refused', reason: 'refusal.contractNotLive' });
    expect(sendingRowOf(itsPhoto).why).toEqual({ kind: 'needs' });
    expect(sendingRowOf(stale).why).toEqual({ kind: 'expired' });
    expect(sendingRowOf(waiting)).toEqual({ id: 'co-1', kind: 'check_out', at: '2026-11-23T16:30:00.000Z' });
  });

  it('shows what was not accepted and why, then what waits', async () => {
    await render(
      <SendingScreen view={{ status: 'ready', notAccepted: [refused, itsPhoto, stale].map(sendingRowOf), waiting: [sendingRowOf(waiting)] }} onBack={() => {}} />,
    );
    expect(screen.getByText('Check-in · Mon 23 Nov, 07:12')).toBeOnTheScreen();
    expect(screen.getByText("Not accepted. This contract isn't active any more.")).toBeOnTheScreen();
    expect(screen.getByText("Not accepted, because its check-in wasn't accepted.")).toBeOnTheScreen();
    expect(screen.getByText('Not sent within 14 days.')).toBeOnTheScreen();
    expect(screen.getByText('Waiting to send (1)')).toBeOnTheScreen();
    expect(screen.getByText('Check-out · Mon 23 Nov, 16:30')).toBeOnTheScreen();
  });

  it('asks before dismissing, since nothing brings it back', async () => {
    const onDismiss = jest.fn();
    await render(<SendingScreen view={{ status: 'ready', notAccepted: [sendingRowOf(stale)], waiting: [] }} onBack={() => {}} onDismiss={onDismiss} />);
    const user = userEvent.setup();
    await user.press(screen.getByRole('button', { name: 'Dismiss' }));
    expect(onDismiss).not.toHaveBeenCalled();
    expect(screen.getByText('Remove it from this phone? It will never be sent.')).toBeOnTheScreen();
    await user.press(screen.getByRole('link', { name: 'Keep it' }));
    expect(screen.queryByText('Remove it from this phone? It will never be sent.')).toBeNull();
    await user.press(screen.getByRole('button', { name: 'Dismiss' }));
    await user.press(screen.getByRole('button', { name: 'Dismiss' }));
    expect(onDismiss).toHaveBeenCalledWith('ph-0');
  });

  it("the slab's one fact counts what's left, refusals ahead of what waits", async () => {
    const { rerender } = await render(
      <SendingScreen view={{ status: 'ready', notAccepted: [refused, itsPhoto].map(sendingRowOf), waiting: [sendingRowOf(waiting)] }} onBack={() => {}} />,
    );
    expect(screen.getByText('2 not accepted')).toBeOnTheScreen();
    expect(screen.queryByText('1 waiting to send')).toBeNull();
    await rerender(<SendingScreen view={{ status: 'ready', notAccepted: [], waiting: [sendingRowOf(waiting)] }} onBack={() => {}} />);
    expect(screen.getByText('1 waiting to send')).toBeOnTheScreen();
    await rerender(<SendingScreen view={{ status: 'ready', notAccepted: [], waiting: [] }} onBack={() => {}} />);
    expect(screen.getByText('Nothing waiting to send')).toBeOnTheScreen();
  });

  it('says when everything has sent, and while the phone reads its list', async () => {
    const { rerender } = await render(<SendingScreen view={{ status: 'ready', notAccepted: [], waiting: [] }} onBack={() => {}} />);
    expect(screen.getByText('Everything has sent.')).toBeOnTheScreen();
    await rerender(<SendingScreen view={{ status: 'loading' }} onBack={() => {}} />);
    expect(screen.getByLabelText("Loading what's on this phone")).toBeOnTheScreen();
  });

  it('"Send again" puts it back to send, with what was moved with it', async () => {
    const store = memoryStore([refused, itsPhoto]);
    const deps: OutboxDeps = {
      openStore: () => Promise.resolve(store),
      client: () => ({ rpc: (fn, args) => mockRpc(fn, args), upload: () => Promise.resolve({ error: null }) }),
      clock: { deviceNow: () => new Date('2026-11-24T08:00:00Z'), uptimeMs: () => Promise.resolve(1_000) },
      anchors: { read: () => Promise.resolve(null), write: () => Promise.resolve() },
      readFile: () => Promise.resolve(new ArrayBuffer(4)),
      deleteFile: () => Promise.resolve(),
    };
    // The server still refuses the check-in, so it comes back to the list.
    mockRpc.mockImplementation((name) =>
      Promise.resolve(name === 'record_check_in' ? { data: null, error: { code: 'contract_not_live' } } : { data: '2026-11-24T08:00:00+00:00', error: null }),
    );
    await render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } })}>
        <OutboxProvider userId="worker-1" deps={deps}>
          <SendingRoute />
        </OutboxProvider>
      </QueryClientProvider>,
    );
    await userEvent.setup().press((await screen.findAllByRole('button', { name: 'Send again' }))[0]);
    await waitFor(() => expect(mockRpc.mock.calls.map(([name]) => name)).toContain('record_check_in'));
    expect(await screen.findByText("Not accepted. This contract isn't active any more.")).toBeOnTheScreen();
  });
});

describe('telling the worker', () => {
  beforeEach(() => {
    mockRpc.mockReset();
  });

  it('signing out with captures waiting warns first; they stay for this account', async () => {
    const onSignOut = jest.fn();
    const view = { status: 'ready', role: 'worker', signedInWith: '024 123 4567', switching: false, signingOut: false } as const;
    await render(<AccountScreen view={view} onSignOut={onSignOut} sending={{ waiting: 3, notAccepted: 0 }} onOpenSending={() => {}} />);
    const user = userEvent.setup();
    await user.press(screen.getByRole('button', { name: 'Sign out' }));
    expect(onSignOut).not.toHaveBeenCalled();
    expect(screen.getByText("3 check-ins or photos haven't sent yet. They'll send when you next sign in on this phone.")).toBeOnTheScreen();
    await user.press(screen.getByRole('link', { name: 'Stay signed in' }));
    await user.press(screen.getByRole('button', { name: 'Sign out' }));
    await user.press(screen.getByRole('button', { name: 'Sign out anyway' }));
    expect(onSignOut).toHaveBeenCalledTimes(1);
  });

  it('with nothing waiting, signs out at once', async () => {
    const onSignOut = jest.fn();
    const view = { status: 'ready', role: 'worker', signedInWith: '024 123 4567', switching: false, signingOut: false } as const;
    await render(<AccountScreen view={view} onSignOut={onSignOut} sending={{ waiting: 0, notAccepted: 0 }} onOpenSending={() => {}} />);
    await userEvent.setup().press(screen.getByRole('button', { name: 'Sign out' }));
    expect(onSignOut).toHaveBeenCalledTimes(1);
  });

  it('the contract and the account say when something was not accepted, and lead to the list', async () => {
    const onOpenSending = jest.fn();
    const tabs: TabItem[] = [
      { key: 'my-work', label: 'My work', icon: 'hard-hat', active: true, onPress: () => {} },
      { key: 'account', label: 'Account', icon: 'user-circle', onPress: () => {} },
    ];
    await render(<WorkerContractScreen view={workerContractStates['photos-to-take']} tabs={tabs} notAccepted={2} onOpenSending={onOpenSending} />);
    expect(screen.getByText("2 check-ins or photos weren't accepted.")).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('link', { name: 'See why' }));
    expect(onOpenSending).toHaveBeenCalledTimes(1);

    const view = { status: 'ready', role: 'worker', signedInWith: '024 123 4567', switching: false, signingOut: false } as const;
    await render(<AccountScreen view={view} sending={{ waiting: 1, notAccepted: 1 }} onOpenSending={onOpenSending} />);
    expect(screen.getByText("1 check-in or photo wasn't accepted.")).toBeOnTheScreen();
    expect(screen.getByText('1 check-in or photo is waiting to send.')).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('link', { name: "See what's on this phone" }));
    expect(onOpenSending).toHaveBeenCalledTimes(2);
  });
});
