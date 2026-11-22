import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, userEvent, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import WorkContractRoute from '@/app/(app)/work/[id]/index';
import WorkRoute from '@/app/(app)/work/index';
import { memoryStore } from '@/features/outbox/outbox';
import { OutboxProvider, type OutboxDeps } from '@/features/outbox/OutboxProvider';
import type { RpcAnswer } from '@/features/outbox/transport';

type Answer = Promise<{ data: unknown; error: unknown }>;
const mockRpc = jest.fn<(name: string, args?: Record<string, unknown>) => Answer>();
const mockPush = jest.fn();
const mockRedirect = jest.fn();
let mockParams: { id?: string } = {};

jest.mock('@/lib/supabase', () => ({ getSupabase: () => ({ rpc: (name: string, args?: Record<string, unknown>) => mockRpc(name, args) }) }));
jest.mock('@/lib/session', () => ({ useSession: () => ({ status: 'signed_in', session: { user: { id: 'worker-1' } } }) }));
jest.mock('@/lib/use-online', () => ({ useOnline: () => true }));
let mockConnected = true;
jest.mock('expo-network', () => ({ useNetworkState: () => ({ isConnected: mockConnected, isInternetReachable: mockConnected }) }));
jest.mock('expo-crypto', () => ({ randomUUID: () => 'c0000000-0000-4000-8000-000000000001' }));
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: (to: unknown) => mockPush(to), replace: () => {}, back: () => {}, canGoBack: () => true }),
  useLocalSearchParams: () => mockParams,
  Redirect: ({ href }: { href: unknown }) => {
    mockRedirect(href);
    return null;
  },
}));

const terms = {
  project_id: 'project-1',
  project_name: 'House at Kasoa',
  place_name: 'Kasoa',
  region: 'Central',
  client_name: 'Akosua Mensah',
  trade_key: 'mason',
  pay_basis: 'weekly',
  daily_rate_pesewas: null,
  weekly_wage_pesewas: 45000,
  working_days: 63,
  hours_start: '07:00:00',
  hours_end: '16:00:00',
  start_date: '2026-11-23',
};
const inviteRow = { id: 'invite-1', expires_at: '2026-12-03T09:00:00Z', ...terms };
const workRow = { contract_id: 'contract-1', mode: 'pilot', ...terms };

// What postgrest-js 2.119 answers when a request never reaches the database: a plain object, not
// the TypeError fetch threw, with status 0.
const noSignal = { message: 'TypeError: Network request failed', details: 'TypeError: Network request failed', hint: '', code: '' };

// What the database holds for this worker; the commands below change it as the real ones do.
let invites: unknown[] = [];
let work: unknown[] = [];
let workFails = false;
// contract_overview()'s answer; with none, it fails and the screen keeps P2's planned days.
let overview: unknown = null;

function database(name: string): Answer {
  if (name === 'my_crew_invites') return Promise.resolve({ data: invites, error: null });
  if (name === 'my_work') return Promise.resolve(workFails ? { data: null, error: noSignal } : { data: work, error: null });
  if (name === 'contract_overview') return Promise.resolve(overview ? { data: overview, error: null } : { data: null, error: noSignal });
  if (name === 'server_time') return Promise.resolve({ data: new Date().toISOString(), error: null });
  if (name === 'record_check_out') return Promise.resolve({ data: [], error: null });
  return Promise.resolve({ data: null, error: { message: `unexpected call: ${name}` } });
}

// Kofi checked in at 07:12, 18 m from the pin, with "Front wall" still to photograph.
const checkedIn = {
  contract: {
    id: 'contract-1',
    project_id: 'project-1',
    project_name: 'House at Kasoa',
    status: 'active',
    start_date: '2026-11-23',
    working_days: 63,
    hours_start: '07:00:00',
    hours_end: '16:00:00',
    is_site_lead: false,
  },
  today: '2026-11-23',
  works_today: true,
  next_working_day: '2026-11-24',
  check_in: {
    id: 'check-in-1',
    device_at: '2026-11-23T07:12:00+00:00',
    received_at: '2026-11-23T07:12:03+00:00',
    ghana_date: '2026-11-23',
    accuracy_m: 6,
    distance_m: 18,
    pin_status: 'confirmed',
    pin_method: 'gps',
    passed: true,
    review_status: 'none',
    photo_window_ends_at: '2026-11-23T16:00:00+00:00',
    out_kind: null,
    out_device_at: null,
    notices: [],
    clock_minutes_out: null,
  },
  consents: { location: true, photos: true },
  rules: {
    pin: { status: 'confirmed', version: 1, method: 'gps', lat: 5.5, lng: -0.4 },
    geofence_m: 50,
    accuracy_threshold_m: 30,
    lenient_week: false,
    lenient_label_geofence_m: 150,
    lenient_label_accuracy_m: 50,
  },
  spots: [{ spot_id: 'spot-1', name: 'Front wall', reference: null, overlay: null, taken_today: false }],
  site_lead: null,
};

// The outbox as the signed-in app has it, with the phone's parts kept here.
function outboxDeps(): OutboxDeps {
  let anchor: string | null = null;
  const store = memoryStore();
  return {
    openStore: () => Promise.resolve(store),
    client: () => ({ rpc: (fn, args) => mockRpc(fn, args) as Promise<RpcAnswer>, upload: () => Promise.resolve({ error: null }) }),
    clock: { deviceNow: () => new Date(), uptimeMs: () => Promise.resolve(50_000_000) },
    anchors: {
      read: () => Promise.resolve(anchor),
      write: (value) => {
        anchor = value;
        return Promise.resolve();
      },
    },
    readFile: () => Promise.resolve(new ArrayBuffer(4)),
    deleteFile: () => Promise.resolve(),
  };
}

function withQueries(children: ReactNode) {
  // An endless cache time schedules no clean-up timer, so nothing is left running after a test.
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } } });
  return (
    <QueryClientProvider client={client}>
      <OutboxProvider userId="worker-1" deps={outboxDeps()}>
        {children}
      </OutboxProvider>
    </QueryClientProvider>
  );
}

// The outbox's clock anchor is no part of what these tests follow.
const calls = () => mockRpc.mock.calls.map(([name]) => name).filter((name) => name !== 'server_time');

// The phone's clock on the fixtures' Monday morning. Only Date is faked, so timers and promises run.
const onMondayMorning = () =>
  jest.useFakeTimers({
    now: new Date('2026-11-23T08:00:00Z'),
    doNotFake: [
      'hrtime',
      'nextTick',
      'performance',
      'queueMicrotask',
      'requestAnimationFrame',
      'cancelAnimationFrame',
      'requestIdleCallback',
      'cancelIdleCallback',
      'setImmediate',
      'clearImmediate',
      'setInterval',
      'clearInterval',
      'setTimeout',
      'clearTimeout',
    ],
  });

describe("the worker's My work tab", () => {
  beforeEach(() => {
    invites = [];
    work = [];
    workFails = false;
    overview = null;
    mockRpc.mockReset();
    mockRpc.mockImplementation(database);
    mockPush.mockReset();
  });

  it('opens on terms waiting to be confirmed, and confirming opens the contract', async () => {
    invites = [inviteRow];
    mockRpc.mockImplementation((name, args) => {
      if (name !== 'confirm_crew_invite') return database(name);
      invites = [];
      work = [workRow];
      return Promise.resolve({ data: { id: 'contract-1', crew_invite_id: args?.p_id }, error: null });
    });
    await render(withQueries(<WorkRoute />));
    expect(await screen.findByText('Confirm your work')).toBeOnTheScreen();
    expect(screen.getByText('Akosua Mensah added you to their crew')).toBeOnTheScreen();

    await userEvent.setup().press(screen.getByRole('button', { name: 'Confirm' }));

    expect(await screen.findByText('Your terms')).toBeOnTheScreen();
    expect(screen.queryByText('Confirm your work')).toBeNull();
    expect(mockRpc).toHaveBeenCalledWith('confirm_crew_invite', { p_id: 'invite-1' });
    // My work reloads before the invites, so the screen never passes through an empty list.
    expect(calls().slice(calls().indexOf('confirm_crew_invite'), calls().indexOf('confirm_crew_invite') + 3)).toEqual(['confirm_crew_invite', 'my_work', 'my_crew_invites']);
  });

  it('a note about terms that are not right needs words, goes trimmed, and My work says it went', async () => {
    invites = [inviteRow];
    mockRpc.mockImplementation((name) => {
      if (name !== 'decline_crew_invite') return database(name);
      invites = [];
      // decline_crew_invite returns nothing.
      return Promise.resolve({ data: null, error: null });
    });
    await render(withQueries(<WorkRoute />));
    const user = userEvent.setup();
    await user.press(await screen.findByRole('button', { name: "Something's not right" }));

    await user.press(screen.getByRole('button', { name: 'Send your note' }));
    expect(screen.getByText("Say what isn't right.")).toBeOnTheScreen();
    expect(calls()).not.toContain('decline_crew_invite');

    await fireEvent.changeText(screen.getByLabelText("What isn't right?"), '  We agreed GHS 500 a week.  ');
    await user.press(screen.getByRole('button', { name: 'Send your note' }));

    expect(await screen.findByText('Sent. WorkFlow Pro has your note.')).toBeOnTheScreen();
    expect(screen.getByText('No work yet. When someone adds you to their crew, it shows here.')).toBeOnTheScreen();
    expect(mockRpc).toHaveBeenCalledWith('decline_crew_invite', { p_id: 'invite-1', p_reason: 'We agreed GHS 500 a week.' });
  });

  it('shows a refusal in words, on the terms it answered', async () => {
    invites = [inviteRow];
    mockRpc.mockImplementation((name) =>
      name === 'confirm_crew_invite' ? Promise.resolve({ data: null, error: { code: 'worker_required', message: 'worker_required' } }) : database(name),
    );
    await render(withQueries(<WorkRoute />));
    await userEvent.setup().press(await screen.findByRole('button', { name: 'Confirm' }));
    expect(await screen.findByText('Switch to worker on your account to confirm this work.')).toBeOnTheScreen();
    expect(screen.getByText('Confirm your work')).toBeOnTheScreen();
  });

  it('without signal, says so on the terms and keeps them', async () => {
    invites = [inviteRow];
    mockRpc.mockImplementation((name) => (name === 'confirm_crew_invite' ? Promise.resolve({ data: null, error: noSignal }) : database(name)));
    await render(withQueries(<WorkRoute />));
    await userEvent.setup().press(await screen.findByRole('button', { name: 'Confirm' }));
    expect(await screen.findByText("Needs signal. Try again when you're online.")).toBeOnTheScreen();
    expect(screen.getByText('Confirm your work')).toBeOnTheScreen();
    expect(calls().slice(calls().indexOf('confirm_crew_invite') + 1)).toEqual([]);
  });

  // The admin withdrew the terms or cleared the record, they ran out, or the project closed, while
  // they were on screen.
  it.each([
    ['crew_invite_not_live', 'This invite has already been answered, withdrawn or has run out.'],
    ['crew_invite_missing', "This invite isn't available to you."],
    ['project_closed', "This project is closed, so it can't be changed."],
  ])('terms that ended (%s) leave the screen when confirming is refused, and My work says why', async (code, line) => {
    invites = [inviteRow];
    mockRpc.mockImplementation((name) => {
      if (name !== 'confirm_crew_invite') return database(name);
      invites = [];
      return Promise.resolve({ data: null, error: { code, message: code } });
    });
    await render(withQueries(<WorkRoute />));
    await userEvent.setup().press(await screen.findByRole('button', { name: 'Confirm' }));

    expect(await screen.findByText('No work yet. When someone adds you to their crew, it shows here.')).toBeOnTheScreen();
    expect(screen.getByText(line)).toBeOnTheScreen();
    expect(screen.queryByText('Confirm your work')).toBeNull();
    expect(calls().slice(calls().indexOf('confirm_crew_invite'))).toEqual(['confirm_crew_invite', 'my_crew_invites']);
  });

  it('terms that ended leave the screen when the note is refused, and My work says why', async () => {
    invites = [inviteRow];
    mockRpc.mockImplementation((name) => {
      if (name !== 'decline_crew_invite') return database(name);
      invites = [];
      return Promise.resolve({ data: null, error: { code: 'crew_invite_missing', message: 'crew_invite_missing' } });
    });
    await render(withQueries(<WorkRoute />));
    const user = userEvent.setup();
    await user.press(await screen.findByRole('button', { name: "Something's not right" }));
    await fireEvent.changeText(screen.getByLabelText("What isn't right?"), 'We agreed GHS 500 a week.');
    await user.press(screen.getByRole('button', { name: 'Send your note' }));

    expect(await screen.findByText('No work yet. When someone adds you to their crew, it shows here.')).toBeOnTheScreen();
    expect(screen.getByText("This invite isn't available to you.")).toBeOnTheScreen();
    expect(screen.queryByText('Sent. WorkFlow Pro has your note.')).toBeNull();
  });

  it('with one engagement, opens on its contract', async () => {
    work = [workRow];
    await render(withQueries(<WorkRoute />));
    expect(await screen.findByText('Your terms')).toBeOnTheScreen();
    expect(screen.getByText('House at Kasoa')).toBeOnTheScreen();
  });

  it("lays today's check-in and the spots still to photograph over the contract, once its site record loads", async () => {
    onMondayMorning();
    work = [workRow];
    overview = checkedIn;
    await render(withQueries(<WorkRoute />));
    expect(await screen.findByText('Checked in 07:12 · 0 of 1 spots photographed')).toBeOnTheScreen();
    expect(screen.getByText('18 m from the site pin · ±6 m')).toBeOnTheScreen();
    expect(screen.getByText('Spots still to photograph')).toBeOnTheScreen();
    expect(screen.getByText('Your terms')).toBeOnTheScreen();
    expect(mockRpc).toHaveBeenCalledWith('contract_overview', { p_contract_id: 'contract-1' });
  });

  it('with several, opens on the list, and each one opens its contract', async () => {
    work = [workRow, { ...workRow, contract_id: 'contract-2', project_name: 'Shop at Weija' }];
    await render(withQueries(<WorkRoute />));
    expect(await screen.findByText("You're on 2 crews")).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByLabelText('Shop at Weija'));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/work/[id]', params: { id: 'contract-2' } });
  });

  it("when the work can't load, says so, and trying again loads it", async () => {
    workFails = true;
    await render(withQueries(<WorkRoute />));
    // The query tries once more on its own before it gives up.
    expect(await screen.findByText("Your work couldn't load. Check your signal, then try again.", {}, { timeout: 5000 })).toBeOnTheScreen();

    workFails = false;
    work = [workRow];
    await userEvent.setup().press(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Your terms')).toBeOnTheScreen();
    await waitFor(() => expect(calls().filter((name) => name === 'my_work').length).toBeGreaterThanOrEqual(3));
  });
});

describe('checking in and out from the contract', () => {
  beforeEach(() => {
    onMondayMorning();
    invites = [];
    work = [workRow];
    workFails = false;
    mockConnected = true;
    mockRpc.mockReset();
    mockRpc.mockImplementation(database);
    mockPush.mockReset();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it('"Check in" on the slab opens the check-in', async () => {
    overview = { ...checkedIn, check_in: null };
    await render(withQueries(<WorkRoute />));
    expect(await screen.findByText('Not checked in today')).toBeOnTheScreen();
    await userEvent.setup().press(await screen.findByRole('button', { name: 'Check in' }));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/work/[id]/check-in', params: { id: 'contract-1' } });
  });

  it('"Take photo" on the slab, and on each spot still to photograph, opens the camera on that spot', async () => {
    overview = checkedIn;
    await render(withQueries(<WorkRoute />));
    const user = userEvent.setup();
    const camera = { pathname: '/work/[id]/camera/[spotId]', params: { id: 'contract-1', spotId: 'spot-1' } };
    await user.press(await screen.findByRole('button', { name: 'Take photo: Front wall' }));
    expect(mockPush).toHaveBeenLastCalledWith(camera);
    await user.press(screen.getByRole('button', { name: 'Take photo' }));
    expect(mockPush).toHaveBeenCalledTimes(2);
    expect(mockPush).toHaveBeenLastCalledWith(camera);
  });

  it('"Check out" asks first, then sends the check-out for the open check-in', async () => {
    overview = checkedIn;
    await render(withQueries(<WorkRoute />));
    const user = userEvent.setup();
    await user.press(await screen.findByRole('button', { name: 'Check out' }));
    expect(screen.getByText('Check out at 08:00? Your hours on site today end then.')).toBeOnTheScreen();
    await user.press(screen.getByRole('link', { name: 'Not yet' }));
    expect(screen.queryByText(/^Check out at/)).toBeNull();
    expect(calls()).not.toContain('record_check_out');

    await user.press(screen.getByRole('button', { name: 'Check out' }));
    await user.press(screen.getByRole('button', { name: 'Check out' }));
    await waitFor(() =>
      expect(mockRpc).toHaveBeenCalledWith('record_check_out', {
        p_id: 'check-in-1',
        p_command_id: 'c0000000-0000-4000-8000-000000000001',
        p_device_at: '2026-11-23T08:00:00.000Z',
      }),
    );
  });

  it('without signal, the check-out shows at once, saved on the phone', async () => {
    mockConnected = false;
    mockRpc.mockImplementation((name) => (name === 'record_check_out' ? Promise.resolve({ data: null, error: noSignal }) : database(name)));
    overview = checkedIn;
    await render(withQueries(<WorkRoute />));
    const user = userEvent.setup();
    await user.press(await screen.findByRole('button', { name: 'Check out' }));
    await user.press(screen.getByRole('button', { name: 'Check out' }));
    expect(await screen.findAllByText('Checked out 08:00')).toHaveLength(2);
    expect(screen.getByText('Saved on your phone. It will send when you have signal.')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Check out' })).toBeNull();
  });

  it('a check-in left open past its window counts as checked out at its end', async () => {
    jest.setSystemTime(new Date('2026-11-23T16:30:00Z'));
    overview = checkedIn;
    await render(withQueries(<WorkRoute />));
    // On the day's block and on the slab.
    expect(await screen.findAllByText('Checked out 16:00')).toHaveLength(2);
    expect(screen.queryByRole('button', { name: 'Check out' })).toBeNull();
  });
});

describe('one engagement, opened from the list', () => {
  beforeEach(() => {
    work = [workRow, { ...workRow, contract_id: 'contract-2', project_name: 'Shop at Weija' }];
    overview = null;
    mockRpc.mockReset();
    mockRpc.mockImplementation(database);
    mockRedirect.mockReset();
  });

  it('shows the contract it names', async () => {
    mockParams = { id: 'contract-2' };
    await render(withQueries(<WorkContractRoute />));
    expect(await screen.findByText('Shop at Weija')).toBeOnTheScreen();
    expect(mockRedirect).not.toHaveBeenCalled();
  });

  it('goes back to My work when the contract is no longer active', async () => {
    mockParams = { id: 'contract-9' };
    await render(withQueries(<WorkContractRoute />));
    await waitFor(() => expect(mockRedirect).toHaveBeenCalledWith('/work'));
  });
});
