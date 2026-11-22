import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, userEvent, waitFor } from '@testing-library/react-native';

import CheckInRoute from '@/app/(app)/work/[id]/check-in';
import { memoryStore } from '@/features/outbox/outbox';
import { OutboxProvider, type OutboxDeps } from '@/features/outbox/OutboxProvider';
import type { RpcAnswer } from '@/features/outbox/transport';

// The check-in route end to end (P3 build sheet, step 6): the way in, the readings, and the capture
// saved in the outbox and sent. The phone's location, camera, clock and database are kept here.

type Answer = Promise<{ data: unknown; error: unknown }>;
const mockRpc = jest.fn<(name: string, args?: Record<string, unknown>) => Answer>();
const mockPush = jest.fn();
let mockOnline = true;
// The consents rows, as the database holds them for this worker.
let mockConsentRows: { kind: string; withdrawn_at: string | null }[] = [];
let mockLocationStart = 'granted';
let mockCameraStart = 'granted';
// The phone hands each location reading to the check-in through this.
let mockReading: ((location: unknown) => void) | null = null;

jest.mock('@/lib/supabase', () => ({
  getSupabase: () => ({
    rpc: (name: string, args?: Record<string, unknown>) => mockRpc(name, args),
    from: () => ({
      select: () => ({ eq: () => ({ in: () => Promise.resolve({ data: mockConsentRows, error: null }) }) }),
      insert: (row: { kind: string }) => {
        mockConsentRows = [...mockConsentRows, { kind: row.kind, withdrawn_at: null }];
        return Promise.resolve({ error: null });
      },
    }),
  }),
}));
jest.mock('@/lib/session', () => ({ useSession: () => ({ status: 'signed_in', session: { user: { id: 'worker-1' } } }) }));
jest.mock('@/lib/use-online', () => ({ useOnline: () => mockOnline }));
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: (to: unknown) => mockPush(to), replace: () => {}, back: () => {}, canGoBack: () => true }),
  useLocalSearchParams: () => ({ id: 'contract-1' }),
}));
jest.mock('expo-network', () => ({ useNetworkState: () => ({ isConnected: mockOnline, isInternetReachable: mockOnline }) }));
jest.mock('expo-crypto', () => ({ randomUUID: () => 'b1000000-0000-4000-8000-000000000001' }));
jest.mock('expo-device', () => ({ modelName: 'itel A70' }));
jest.mock('expo-haptics', () => ({
  notificationAsync: () => Promise.resolve(),
  impactAsync: () => Promise.resolve(),
  NotificationFeedbackType: { Success: 'success' },
  ImpactFeedbackStyle: { Light: 'light' },
}));
// Each permission as the phone answers it: asked once, then granted.
jest.mock('expo-location', () => {
  const { useState } = require('react');
  return {
    useForegroundPermissions: () => {
      const [status, setStatus] = useState(mockLocationStart);
      return [{ status }, () => (setStatus('granted'), Promise.resolve({ status: 'granted' }))];
    },
    requestForegroundPermissionsAsync: () => Promise.resolve({ status: 'granted', granted: true, canAskAgain: true, expires: 'never', android: { accuracy: 'fine' } }),
    watchPositionAsync: (_options: unknown, callback: (location: unknown) => void) => {
      mockReading = callback;
      return Promise.resolve({ remove: () => (mockReading = null) });
    },
    Accuracy: { Highest: 6 },
  };
});
jest.mock('expo-camera', () => {
  const { useState } = require('react');
  return {
    useCameraPermissions: () => {
      const [status, setStatus] = useState(mockCameraStart);
      return [{ status }, () => (setStatus('granted'), Promise.resolve({ status: 'granted' }))];
    },
  };
});

const pin = { lat: 5.5345, lng: -0.4168 };
const live = (kind: string) => mockConsentRows.some((row) => row.kind === kind && row.withdrawn_at === null);
const overview = () => ({
  contract: {
    id: 'contract-1',
    project_id: 'project-1',
    project_name: 'House at Kasoa',
    status: 'active',
    start_date: '2026-11-23',
    working_days: 31,
    hours_start: '07:00:00',
    hours_end: '16:00:00',
    is_site_lead: false,
  },
  today: '2026-11-23',
  works_today: true,
  next_working_day: '2026-11-24',
  check_in: null,
  consents: { location: live('location_at_check_in'), photos: live('site_photos') },
  rules: {
    pin: { status: 'confirmed', version: 1, method: 'gps', ...pin },
    geofence_m: 50,
    accuracy_threshold_m: 30,
    lenient_week: false,
    lenient_label_geofence_m: 150,
    lenient_label_accuracy_m: 50,
  },
  spots: [],
  site_lead: null,
});

const noSignal = { message: 'TypeError: Network request failed', details: 'TypeError: Network request failed', hint: '', code: '' };
let checkInAnswer: { data: unknown; error: unknown } = { data: [], error: null };

function database(name: string): Answer {
  if (name === 'contract_overview') return Promise.resolve({ data: overview(), error: null });
  if (name === 'server_time') return Promise.resolve(mockOnline ? { data: '2026-11-23T08:00:00+00:00', error: null } : { data: null, error: noSignal });
  if (name === 'record_check_in') return Promise.resolve(checkInAnswer);
  return Promise.resolve({ data: null, error: { message: `unexpected call: ${name}` } });
}

function outboxDeps(): OutboxDeps {
  let anchor: string | null = null;
  return {
    openStore: () => Promise.resolve(memoryStore()),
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

async function open() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } } });
  await render(
    <QueryClientProvider client={client}>
      <OutboxProvider userId="worker-1" deps={outboxDeps()}>
        <CheckInRoute />
      </OutboxProvider>
    </QueryClientProvider>,
  );
}

// A reading 18 m north of the pin, a thousandth of a degree of latitude being 111.2 m.
async function readingArrives(accuracy = 6) {
  await waitFor(() => expect(mockReading).not.toBeNull());
  await act(async () => {
    mockReading?.({ coords: { latitude: pin.lat + 18 / 111_195.08, longitude: pin.lng, accuracy }, mocked: false, timestamp: Date.now() });
  });
}

const checkInCall = () => mockRpc.mock.calls.find(([name]) => name === 'record_check_in')?.[1];

describe('checking in', () => {
  beforeEach(() => {
    // Monday morning on the phone's clock. Only Date is faked, so timers and promises run.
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
    mockOnline = true;
    mockConsentRows = [
      { kind: 'location_at_check_in', withdrawn_at: null },
      { kind: 'site_photos', withdrawn_at: null },
    ];
    mockLocationStart = 'granted';
    mockCameraStart = 'granted';
    mockReading = null;
    checkInAnswer = { data: [], error: null };
    mockRpc.mockReset();
    mockRpc.mockImplementation(database);
    mockPush.mockReset();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it('measures, then saves the check-in and sends it with its anchor and the upload times', async () => {
    await open();
    await readingArrives();
    expect(await screen.findByText('18 m from the site pin, accurate to 6 m')).toBeOnTheScreen();

    await userEvent.setup().press(screen.getByRole('button', { name: 'Check in' }));

    expect(await screen.findByText('Checked in 08:00')).toBeOnTheScreen();
    await waitFor(() => expect(checkInCall()).toBeDefined());
    expect(checkInCall()).toMatchObject({
      p_id: 'b1000000-0000-4000-8000-000000000001',
      p_contract_id: 'contract-1',
      p_device_at: '2026-11-23T08:00:00.000Z',
      p_accuracy_m: 6,
      p_mocked: false,
      p_uptime_ms_capture: 50_000_000,
      p_anchor_server_at: '2026-11-23T08:00:00.000Z',
      p_device_model: 'itel A70',
      p_device_at_upload: '2026-11-23T08:00:00.000Z',
      p_uptime_ms_upload: 50_000_000,
    });
    await waitFor(() => expect(screen.queryByText('Saved on your phone. It will send when you have signal.')).toBeNull());
  });

  it('without signal, keeps the check-in on the phone with the anchor it holds, and says so', async () => {
    mockOnline = false;
    checkInAnswer = { data: null, error: noSignal };
    await open();
    await readingArrives();
    await userEvent.setup().press(await screen.findByRole('button', { name: 'Check in' }));

    expect(await screen.findByText('Saved on your phone. It will send when you have signal.')).toBeOnTheScreen();
    expect(screen.getByText('Checked in 08:00')).toBeOnTheScreen();
  });

  it("a refusal comes back to the screen in words, and the check-in isn't shown as done", async () => {
    checkInAnswer = { data: null, error: { code: 'check_in_open', message: 'check_in_open' } };
    await open();
    await readingArrives();
    await userEvent.setup().press(await screen.findByRole('button', { name: 'Check in' }));

    expect(await screen.findByText("You're already checked in. Check out first.")).toBeOnTheScreen();
    expect(screen.queryByText('Checked in 08:00')).toBeNull();
  });

  it('the first time: consent, then the location explainer and its prompt, then the camera explainer and its prompt', async () => {
    mockConsentRows = [];
    mockLocationStart = 'undetermined';
    mockCameraStart = 'undetermined';
    await open();
    const user = userEvent.setup();

    expect(await screen.findByText('Before your first check-in')).toBeOnTheScreen();
    await user.press(screen.getByRole('checkbox', { name: 'I agree to my location being read when I check in' }));
    await user.press(screen.getByRole('checkbox', { name: 'I agree to my site photos being kept on the record' }));
    await user.press(screen.getByRole('button', { name: 'Continue' }));

    expect(await screen.findByText("Keep 'Precise' on")).toBeOnTheScreen();
    expect(mockConsentRows.map((row) => row.kind)).toEqual(['location_at_check_in', 'site_photos']);
    await user.press(screen.getByRole('button', { name: 'Continue' }));

    expect(await screen.findByText(/^Next, your phone asks whether WorkFlow Pro may use the camera/)).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Continue' }));

    await readingArrives();
    expect(await screen.findByText('18 m from the site pin, accurate to 6 m')).toBeOnTheScreen();
  });

  it('with consent withdrawn since, points to the consent settings instead of asking again', async () => {
    mockConsentRows = [{ kind: 'location_at_check_in', withdrawn_at: '2026-11-20T10:00:00Z' }];
    await open();

    expect(await screen.findByText('Turn on location for check-ins in Settings')).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Turn on location' }));
    expect(mockPush).toHaveBeenCalledWith('/settings/consents');
    expect(mockReading).toBeNull();
  });
});
