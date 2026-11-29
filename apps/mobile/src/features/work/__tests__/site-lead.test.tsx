import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, userEvent, waitFor } from '@testing-library/react-native';

import PinCaptureRoute from '@/app/(app)/work/[id]/pin';
import ProposeSpotRoute from '@/app/(app)/work/[id]/spots/new';
import type { TabItem } from '@/components/TabBar';
import { workerContractStates } from '@/dev/fixtures/worker-contract';
import { memoryStore } from '@/features/outbox/outbox';
import { OutboxProvider, type OutboxDeps } from '@/features/outbox/OutboxProvider';
import type { RpcAnswer } from '@/features/outbox/transport';

import type { Reading } from '../check-in-flow';
import { failedPinArgs, pinProgress, proposePinArgs } from '../pin-capture';
import { PinCaptureScreen, type PinCaptureView } from '../PinCaptureScreen';
import { WorkerContractScreen } from '../WorkerContractScreen';

// The site lead's tools (P3 build sheet, step 6; section 5.10; SR-26, SR-74; DS-17): placing the
// pin from a minute of readings, and proposing a photo spot with its reference photo.

type Answer = Promise<{ data: unknown; error: unknown }>;
const mockRpc = jest.fn<(name: string, args?: Record<string, unknown>) => Answer>();
const mockBack = jest.fn();
const mockUploads: string[] = [];
let mockReading: ((location: unknown) => void) | null = null;

jest.mock('@/lib/supabase', () => ({ getSupabase: () => ({ rpc: (name: string, args?: Record<string, unknown>) => mockRpc(name, args) }) }));
jest.mock('@/lib/session', () => ({ useSession: () => ({ status: 'signed_in', session: { user: { id: 'lead-1' } } }) }));
jest.mock('@/lib/use-online', () => ({ useOnline: () => true }));
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => mockBack(), canGoBack: () => true }),
  useLocalSearchParams: () => ({ id: 'contract-1' }),
}));
jest.mock('expo-network', () => ({ useNetworkState: () => ({ isConnected: true, isInternetReachable: true }) }));
let mockUuid = 0;
jest.mock('expo-crypto', () => ({ randomUUID: () => `c0000000-0000-4000-8000-00000000000${(mockUuid += 1)}` }));
jest.mock('expo-haptics', () => ({
  impactAsync: () => Promise.resolve(),
  notificationAsync: () => Promise.resolve(),
  ImpactFeedbackStyle: { Light: 'light' },
  NotificationFeedbackType: { Success: 'success' },
}));
jest.mock('expo-image', () => {
  const { View } = require('react-native');
  return { Image: ({ source }: { source: { uri: string } }) => <View testID={`image ${source.uri}`} /> };
});
jest.mock('expo-location', () => ({
  requestForegroundPermissionsAsync: () => Promise.resolve({ status: 'granted', granted: true, canAskAgain: true, expires: 'never', android: { accuracy: 'fine' } }),
  watchPositionAsync: (_options: unknown, callback: (location: unknown) => void) => {
    mockReading = callback;
    return Promise.resolve({ remove: () => (mockReading = null) });
  },
  Accuracy: { Highest: 6 },
}));
jest.mock('expo-camera', () => {
  const { forwardRef, useEffect, useImperativeHandle } = require('react');
  const { View } = require('react-native');
  return {
    useCameraPermissions: () => [{ status: 'granted', granted: true, canAskAgain: true, expires: 'never' }, () => Promise.resolve({ granted: true })],
    CameraView: forwardRef(({ onCameraReady }: { onCameraReady?: () => void }, ref: unknown) => {
      useImperativeHandle(ref, () => ({ takePictureAsync: () => Promise.resolve({ uri: 'file:///cache/shot.jpg', width: 3000, height: 4000 }) }));
      useEffect(() => onCameraReady?.(), []);
      return <View testID="camera" />;
    }),
  };
});
jest.mock('@/features/work/photo-file', () => ({
  savePhoto: (id: string) => Promise.resolve({ uri: `file:///photos/${id}.jpg`, bytes: 151_000, sha256: 'b'.repeat(64), width: 1200, height: 1600 }),
  discardPhoto: () => Promise.resolve(),
  storageLow: () => false,
  overlaySource: () => Promise.resolve(null),
  keepOverlays: () => Promise.resolve(),
}));

const site = { lat: 5.5345, lng: -0.4168 };
// A reading `north` metres north of the plot's middle, a thousandth of a degree being 111.2 m.
const reading = (accuracy: number, north = 0): Reading => ({ lat: site.lat + north / 111_195.08, lng: site.lng, accuracy, mocked: false, at: 0 });

describe('the pin capture', () => {
  it('counts the good readings as they come, settles on 3, and fails the minute with fewer', () => {
    expect(pinProgress([], false)).toEqual({ kind: 'looking', good: 0, latest: null });
    expect(pinProgress([reading(6), reading(14.4)], false)).toEqual({ kind: 'looking', good: 1, latest: 14 });
    const ready = pinProgress([reading(4, 1), reading(6), reading(8, -1)], false);
    expect(ready).toMatchObject({ kind: 'ready', accuracy: 6, fixes: 3, looking: true });
    expect(pinProgress([reading(4), reading(6), reading(8)], true)).toMatchObject({ kind: 'ready', looking: false });
    expect(pinProgress([reading(6), reading(12)], true)).toEqual({ kind: 'failed', good: 1, best: 6 });
    expect(pinProgress([], true)).toEqual({ kind: 'failed', good: 0, best: null });
  });

  it('places no pin from readings an app is changing, however good they look', () => {
    expect(pinProgress([reading(4), { ...reading(5), mocked: true }, reading(6)], true)).toEqual({ kind: 'mocked' });
  });

  it('proposes with the version shown and a command id, and records a failed minute as it was', () => {
    const ready = pinProgress([reading(4), reading(6), reading(8)], true);
    if (ready.kind !== 'ready') throw new Error('expected a pin');
    expect(proposePinArgs('project-1', 2, 'cmd-1', ready)).toEqual({
      p_id: 'project-1',
      p_expected_version: 2,
      p_command_id: 'cmd-1',
      p_lat: ready.lat,
      p_lng: ready.lng,
      p_accuracy_m: 6,
      p_fix_count: 3,
    });
    expect(failedPinArgs('project-1', 'cmd-2', { kind: 'failed', good: 1, best: 6 })).toEqual({ p_id: 'project-1', p_command_id: 'cmd-2', p_accuracy_m: 6, p_fix_count: 1 });
  });
});

const view = (progress: PinCaptureView): PinCaptureView => progress;

describe('PinCaptureScreen', () => {
  it('says where to stand and shows the good readings as they come', async () => {
    await render(<PinCaptureScreen view={view({ status: 'ready', projectName: 'House at Kasoa', progress: { kind: 'looking', good: 2, latest: 7 }, sending: false })} />);
    expect(screen.getByText('Stand in the middle of the plot')).toBeOnTheScreen();
    expect(screen.getByText('2 of 3 good readings')).toBeOnTheScreen();
    expect(screen.getByText('Latest reading: accurate to 7 m')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Propose this pin' })).toBeNull();
  });

  it('once ready, proposes the pin; offline, it needs signal', async () => {
    const onPropose = jest.fn();
    const ready = view({ status: 'ready', projectName: 'House at Kasoa', progress: { kind: 'ready', lat: 1, lng: 1, accuracy: 4, fixes: 5, looking: true }, sending: false });
    const { rerender } = await render(<PinCaptureScreen view={ready} onPropose={onPropose} />);
    expect(screen.getByText('Ready: accurate to 4 m, from 5 good readings')).toBeOnTheScreen();
    // Once ready, the "Ready" line is the one count (/design-review FINDING-002, 28 Nov 2026).
    expect(screen.queryByText('3 of 3 good readings')).toBeNull();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Propose this pin' }));
    expect(onPropose).toHaveBeenCalledTimes(1);

    await rerender(<PinCaptureScreen view={ready} offline onPropose={onPropose} />);
    expect(screen.getByText("You're offline. Proposing the pin needs signal.")).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: "Needs signal. Try again when you're online.", disabled: true })).toBeOnTheScreen();
  });

  it('after a minute without 3 good readings, says what to do and offers to try again', async () => {
    const onTryAgain = jest.fn();
    await render(<PinCaptureScreen view={view({ status: 'ready', projectName: 'House at Kasoa', progress: { kind: 'failed', good: 1, best: 12 }, sending: false })} onTryAgain={onTryAgain} />);
    expect(screen.getByText(/^Your phone couldn't get 3 readings of 10 m or better\./)).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Try again' }));
    expect(onTryAgain).toHaveBeenCalledTimes(1);
  });

  it('without an open check-in, or with the pin already proposed, says so', async () => {
    const { rerender } = await render(<PinCaptureScreen view={{ status: 'blocked', projectName: 'House at Kasoa', block: 'check-in-first' }} />);
    expect(screen.getByText('Check in first to place the pin.')).toBeOnTheScreen();
    await rerender(<PinCaptureScreen view={{ status: 'blocked', projectName: 'House at Kasoa', block: 'proposed' }} />);
    expect(screen.getByText('Pin proposed. Waiting for the client to confirm it.')).toBeOnTheScreen();
  });
});

const tabs: TabItem[] = [
  { key: 'my-work', label: 'My work', icon: 'hard-hat', active: true, onPress: () => {} },
  { key: 'account', label: 'Account', icon: 'user-circle', onPress: () => {} },
];
const leading = {
  ...workerContractStates['photos-to-take'],
  contract: {
    ...(workerContractStates['photos-to-take'] as { contract: object }).contract,
    siteLead: {
      pin: 'none',
      captureFailed: false,
      spots: [
        { spotId: 'front', name: 'Front wall', status: 'live', reason: null, referenceWaiting: false, referenceRejectedReason: 'Too dark' },
        { spotId: 'gate', name: 'Gate', status: 'proposed', reason: null, referenceWaiting: true, referenceRejectedReason: null },
        { spotId: 'roof', name: 'Roof', status: 'rejected', reason: 'Not safe to reach', referenceWaiting: false, referenceRejectedReason: null },
      ],
    },
  },
} as Parameters<typeof WorkerContractScreen>[0]['view'];

describe("the site lead's part of the contract", () => {
  it('shows the pin and each spot with where it stands, and the tools on site', async () => {
    const onPlacePin = jest.fn();
    const onProposeSpot = jest.fn();
    const onNewReference = jest.fn();
    await render(<WorkerContractScreen view={leading} tabs={tabs} onPlacePin={onPlacePin} onProposeSpot={onProposeSpot} onNewReference={onNewReference} />);
    const user = userEvent.setup();
    expect(screen.getByText("You're the site lead")).toBeOnTheScreen();
    expect(screen.getByText('No site pin yet')).toBeOnTheScreen();
    expect(screen.getByText('New reference not approved: Too dark')).toBeOnTheScreen();
    expect(screen.getByText('Waiting for the client to approve it')).toBeOnTheScreen();
    expect(screen.getByText('Not approved: Not safe to reach')).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Place the pin' }));
    await user.press(screen.getByRole('button', { name: 'New reference' }));
    await user.press(screen.getByRole('button', { name: 'Propose a photo spot' }));
    expect(onPlacePin).toHaveBeenCalledTimes(1);
    expect(onNewReference).toHaveBeenCalledWith('front');
    expect(onProposeSpot).toHaveBeenCalledTimes(1);
  });

  it("offers a proposed spot's photo again when the last one never reached the client", async () => {
    const onNewReference = jest.fn();
    const stuck = {
      ...leading,
      contract: {
        ...(leading as { contract: { siteLead: object } }).contract,
        siteLead: { pin: 'none', captureFailed: false, spots: [{ spotId: 'gate', name: 'Gate', status: 'proposed', reason: null, referenceWaiting: false, referenceRejectedReason: null }] },
      },
    } as Parameters<typeof WorkerContractScreen>[0]['view'];
    await render(<WorkerContractScreen view={stuck} tabs={tabs} onNewReference={onNewReference} />);
    // It doesn't say it's waiting for the client, who has no photo to approve it by.
    expect(screen.getByText("Its photo didn't reach the client. Take it again.")).toBeOnTheScreen();
    expect(screen.queryByText('Waiting for the client to approve it')).toBeNull();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Take its photo' }));
    expect(onNewReference).toHaveBeenCalledWith('gate');
  });

  it('without an open check-in, says to check in first', async () => {
    await render(<WorkerContractScreen view={leading} tabs={tabs} />);
    expect(screen.getByText('Check in to place the pin or propose spots.')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Place the pin' })).toBeNull();
  });
});

// The routes end to end, against an overview and commands kept here.
const overview = {
  contract: {
    id: 'contract-1',
    project_id: 'project-1',
    project_name: 'House at Kasoa',
    status: 'active',
    start_date: '2026-11-16',
    working_days: 31,
    hours_start: '07:00:00',
    hours_end: '16:00:00',
    is_site_lead: true,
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
    distance_m: null,
    pin_status: null,
    pin_method: null,
    passed: true,
    review_status: 'none',
    photo_window_ends_at: '2026-11-23T16:00:00+00:00',
    out_kind: null,
    out_device_at: null,
    notices: [],
    clock_minutes_out: null,
  },
  consents: { location: true, photos: true },
  rules: { pin: null, geofence_m: 50, accuracy_threshold_m: 30, lenient_week: false, lenient_label_geofence_m: 150, lenient_label_accuracy_m: 50 },
  spots: [],
  site_lead: { pin_status: 'none', pin_version: 0, capture_failed: false, spots: [] },
};
let answers: Record<string, { data: unknown; error: unknown }> = {};

function database(name: string): Answer {
  if (name === 'contract_overview') return Promise.resolve({ data: overview, error: null });
  if (name === 'server_time') return Promise.resolve({ data: '2026-11-23T08:00:00+00:00', error: null });
  return Promise.resolve(answers[name] ?? { data: [], error: null });
}

function outboxDeps(): OutboxDeps {
  return {
    openStore: () => Promise.resolve(memoryStore()),
    client: () => ({
      rpc: (fn, args) => mockRpc(fn, args) as Promise<RpcAnswer>,
      upload: (_bucket, path) => {
        mockUploads.push(path);
        return Promise.resolve({ error: null });
      },
    }),
    clock: { deviceNow: () => new Date(), uptimeMs: () => Promise.resolve(50_000_000) },
    anchors: { read: () => Promise.resolve(null), write: () => Promise.resolve() },
    readFile: () => Promise.resolve(new ArrayBuffer(8)),
    deleteFile: () => Promise.resolve(),
  };
}

async function open(route: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } } });
  await render(
    <QueryClientProvider client={client}>
      <OutboxProvider userId="lead-1" deps={outboxDeps()}>
        {route}
      </OutboxProvider>
    </QueryClientProvider>,
  );
}

const callOf = (name: string) => mockRpc.mock.calls.find(([fn]) => fn === name)?.[1];

describe("the site lead's routes", () => {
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
    answers = {};
    mockUuid = 0;
    mockReading = null;
    mockUploads.length = 0;
    mockRpc.mockReset();
    mockRpc.mockImplementation(database);
    mockBack.mockReset();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it('places the pin from 3 good readings and proposes it with the version shown', async () => {
    await open(<PinCaptureRoute />);
    await waitFor(() => expect(mockReading).not.toBeNull());
    for (const accuracy of [4, 6, 8]) {
      await act(async () => mockReading?.({ coords: { latitude: site.lat, longitude: site.lng, accuracy }, mocked: false, timestamp: Date.now() }));
    }
    expect(await screen.findByText('Ready: accurate to 6 m, from 3 good readings')).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Propose this pin' }));

    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
    expect(callOf('propose_site_pin')).toMatchObject({
      p_id: 'project-1',
      p_expected_version: 0,
      p_command_id: 'c0000000-0000-4000-8000-000000000001',
      p_accuracy_m: 6,
      p_fix_count: 3,
    });
  });

  it('proposes a spot by name with its reference photo, sent through begin, upload and complete', async () => {
    answers = { begin_reference_photo: { data: [{ storage_path: 'projects/project-1/spots/s/ref.jpg' }], error: null } };
    await open(<ProposeSpotRoute />);
    const user = userEvent.setup();
    await fireEvent.changeText(await screen.findByLabelText('Spot name'), '  Front wall ');
    await user.press(screen.getByRole('button', { name: 'Take the reference photo' }));
    await user.press(await screen.findByRole('button', { name: 'Take photo' }));
    expect(await screen.findByText('Reference photo for Front wall')).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Send for approval' }));

    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
    const spotId = (callOf('propose_photo_spot') as { p_id: string }).p_id;
    expect(callOf('propose_photo_spot')).toEqual({ p_id: spotId, p_project_id: 'project-1', p_name: 'Front wall' });
    expect(callOf('begin_reference_photo')).toMatchObject({ p_spot_id: spotId, p_bytes: 151_000, p_sha256: 'b'.repeat(64), p_width: 1200, p_height: 1600 });
    expect(mockUploads).toEqual(['projects/project-1/spots/s/ref.jpg']);
    expect(mockRpc.mock.calls.map(([fn]) => fn)).toContain('complete_photo');
  });

  it('a name already in use goes back to the name, with the photo kept', async () => {
    answers = { propose_photo_spot: { data: null, error: { code: 'spot_name_taken', message: 'spot_name_taken' } } };
    await open(<ProposeSpotRoute />);
    const user = userEvent.setup();
    await fireEvent.changeText(await screen.findByLabelText('Spot name'), 'Front wall');
    await user.press(screen.getByRole('button', { name: 'Take the reference photo' }));
    await user.press(await screen.findByRole('button', { name: 'Take photo' }));
    await user.press(await screen.findByRole('button', { name: 'Send for approval' }));

    expect(await screen.findByText('A photo spot with that name is already in use on this project.')).toBeOnTheScreen();
    expect(callOf('begin_reference_photo')).toBeUndefined();
    await fireEvent.changeText(screen.getByLabelText('Spot name'), 'Front wall, left');
    await user.press(screen.getByRole('button', { name: 'Take the reference photo' }));
    // The shot is still there to send.
    expect(await screen.findByRole('button', { name: 'Send for approval' })).toBeOnTheScreen();
  });
});
