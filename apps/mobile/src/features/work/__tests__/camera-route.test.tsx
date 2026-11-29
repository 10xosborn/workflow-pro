import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, userEvent, waitFor } from '@testing-library/react-native';

import SpotCameraRoute from '@/app/(app)/work/[id]/camera/[spotId]';
import { memoryStore } from '@/features/outbox/outbox';
import { OutboxProvider, type OutboxDeps } from '@/features/outbox/OutboxProvider';
import type { RpcAnswer } from '@/features/outbox/transport';

// The spot camera route end to end (P3 build sheet, step 6): the shot taken, kept with its caption,
// saved in the outbox and sent through begin_photo, the upload and complete_photo, then on to the
// next spot. The camera, the photo's file and the database are kept here.

type Answer = Promise<{ data: unknown; error: unknown }>;
const mockRpc = jest.fn<(name: string, args?: Record<string, unknown>) => Answer>();
const mockReplace = jest.fn();
const mockBack = jest.fn();
const mockDiscard = jest.fn();
const mockUploads: string[] = [];
let mockOnline = true;
let mockSpot = 'front';

jest.mock('@/lib/supabase', () => ({ getSupabase: () => ({ rpc: (name: string, args?: Record<string, unknown>) => mockRpc(name, args) }) }));
jest.mock('@/lib/session', () => ({ useSession: () => ({ status: 'signed_in', session: { user: { id: 'worker-1' } } }) }));
jest.mock('@/lib/use-online', () => ({ useOnline: () => mockOnline }));
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: () => {}, replace: (to: unknown) => mockReplace(to), back: () => mockBack(), canGoBack: () => true }),
  useLocalSearchParams: () => ({ id: 'contract-1', spotId: mockSpot }),
}));
jest.mock('expo-network', () => ({ useNetworkState: () => ({ isConnected: mockOnline, isInternetReachable: mockOnline }) }));
jest.mock('expo-crypto', () => ({ randomUUID: () => 'b2000000-0000-4000-8000-000000000001' }));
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
// The camera is ready at once, and its shot is a 3000 by 4000 portrait.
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
// The shot as the phone keeps it: resized, re-encoded and hashed.
jest.mock('@/features/work/photo-file', () => ({
  savePhoto: (id: string) => Promise.resolve({ uri: `file:///photos/${id}.jpg`, bytes: 183_204, sha256: 'a'.repeat(64), width: 1200, height: 1600 }),
  discardPhoto: (uri: string) => {
    mockDiscard(uri);
    return Promise.resolve();
  },
  storageLow: () => false,
  overlaySource: (photo: { photoId: string }) => Promise.resolve(`file:///overlays/${photo.photoId}.jpg`),
  keepOverlays: () => Promise.resolve(),
}));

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
    pin: { status: 'confirmed', version: 1, method: 'gps', lat: 5.5345, lng: -0.4168 },
    geofence_m: 50,
    accuracy_threshold_m: 30,
    lenient_week: false,
    lenient_label_geofence_m: 150,
    lenient_label_accuracy_m: 50,
  },
  spots: [
    { spot_id: 'front', name: 'Front wall', reference: { photo_id: 'ref-front', path: 'contract-0/ref-front.jpg', valid_from: '2026-11-16T09:00:00+00:00' }, overlay: null, taken_today: false },
    { spot_id: 'back', name: 'Back wall', reference: null, overlay: null, taken_today: false },
  ],
  site_lead: null,
};

// What contract_overview() answers; a test may photograph the day's last spot.
let currentOverview: typeof overview = overview;

const noSignal = { message: 'TypeError: Network request failed', details: 'TypeError: Network request failed', hint: '', code: '' };

function database(name: string): Answer {
  if (name === 'contract_overview') return Promise.resolve({ data: currentOverview, error: null });
  if (name === 'server_time') return Promise.resolve(mockOnline ? { data: '2026-11-23T07:40:00+00:00', error: null } : { data: null, error: noSignal });
  if (!mockOnline) return Promise.resolve({ data: null, error: noSignal });
  if (name === 'begin_photo') return Promise.resolve({ data: [{ storage_path: 'contract-1/b2000000-0000-4000-8000-000000000001.jpg' }], error: null });
  if (name === 'complete_photo') return Promise.resolve({ data: [], error: null });
  return Promise.resolve({ data: null, error: { message: `unexpected call: ${name}` } });
}

function outboxDeps(): OutboxDeps {
  let anchor: string | null = null;
  return {
    openStore: () => Promise.resolve(memoryStore()),
    client: () => ({
      rpc: (fn, args) => mockRpc(fn, args) as Promise<RpcAnswer>,
      upload: (_bucket, path) => {
        mockUploads.push(path);
        return Promise.resolve(mockOnline ? { error: null } : { error: { status: 0 } });
      },
    }),
    clock: { deviceNow: () => new Date(), uptimeMs: () => Promise.resolve(50_000_000) },
    anchors: {
      read: () => Promise.resolve(anchor),
      write: (value) => {
        anchor = value;
        return Promise.resolve();
      },
    },
    readFile: () => Promise.resolve(new ArrayBuffer(8)),
    deleteFile: () => Promise.resolve(),
  };
}

async function open() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } } });
  await render(
    <QueryClientProvider client={client}>
      <OutboxProvider userId="worker-1" deps={outboxDeps()}>
        <SpotCameraRoute />
      </OutboxProvider>
    </QueryClientProvider>,
  );
}

const beginCall = () => mockRpc.mock.calls.find(([name]) => name === 'begin_photo')?.[1];

describe('the spot camera route', () => {
  beforeEach(() => {
    // Monday morning on the phone's clock. Only Date is faked, so timers and promises run.
    jest.useFakeTimers({
      now: new Date('2026-11-23T07:40:00Z'),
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
    mockSpot = 'front';
    currentOverview = overview;
    mockUploads.length = 0;
    mockRpc.mockReset();
    mockRpc.mockImplementation(database);
    mockReplace.mockReset();
    mockBack.mockReset();
    mockDiscard.mockReset();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it('lines the view up with the reference, keeps the shot with its caption, sends it, and moves on to the next spot', async () => {
    await open();
    expect(await screen.findByText('Front wall · 0 of 2 spots today')).toBeOnTheScreen();
    expect(await screen.findByTestId('image file:///overlays/ref-front.jpg')).toBeOnTheScreen();
    const user = userEvent.setup();

    await user.press(await screen.findByRole('button', { name: 'Take photo' }));
    expect(await screen.findByTestId('image file:///photos/b2000000-0000-4000-8000-000000000001.jpg')).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByLabelText('Caption (optional)'), 'Second course laid');
    await user.press(screen.getByRole('button', { name: 'Use photo' }));

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith({ pathname: '/work/[id]/camera/[spotId]', params: { id: 'contract-1', spotId: 'back' } }));
    await waitFor(() => expect(mockRpc.mock.calls.map(([name]) => name)).toContain('complete_photo'));
    expect(beginCall()).toMatchObject({
      p_id: 'b2000000-0000-4000-8000-000000000001',
      p_check_in_id: 'check-in-1',
      p_spot_id: 'front',
      p_device_at: '2026-11-23T07:40:00.000Z',
      p_bytes: 183_204,
      p_sha256: 'a'.repeat(64),
      p_width: 1200,
      p_height: 1600,
      p_caption: 'Second course laid',
    });
    expect(mockUploads).toEqual(['contract-1/b2000000-0000-4000-8000-000000000001.jpg']);
    expect(mockDiscard).not.toHaveBeenCalled();
  });

  it('a retake lets the first shot go', async () => {
    await open();
    const user = userEvent.setup();
    await user.press(await screen.findByRole('button', { name: 'Take photo' }));
    await user.press(await screen.findByRole('button', { name: 'Retake' }));

    expect(mockDiscard).toHaveBeenCalledWith('file:///photos/b2000000-0000-4000-8000-000000000001.jpg');
    expect(await screen.findByRole('button', { name: 'Take photo' })).toBeOnTheScreen();
    expect(beginCall()).toBeUndefined();
  });

  it('without signal, keeps the photo on the phone and still moves on', async () => {
    mockOnline = false;
    mockSpot = 'back';
    await open();
    const user = userEvent.setup();
    // Back wall has no reference, and none is saved on the phone.
    expect(await screen.findByText('No reference saved on this phone. Take the photo anyway.')).toBeOnTheScreen();
    await user.press(await screen.findByRole('button', { name: 'Take photo' }));
    await user.press(await screen.findByRole('button', { name: 'Use photo' }));

    // Front wall is still to photograph, so the camera moves on to it.
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith({ pathname: '/work/[id]/camera/[spotId]', params: { id: 'contract-1', spotId: 'front' } }));
    expect(mockRpc.mock.calls.map(([name]) => name)).not.toContain('complete_photo');
  });

  it("after the day's last spot, goes back to the contract", async () => {
    currentOverview = { ...overview, spots: [{ ...overview.spots[0], taken_today: true }, overview.spots[1]] };
    mockSpot = 'back';
    await open();
    expect(await screen.findByText('Back wall · 1 of 2 spots today')).toBeOnTheScreen();
    const user = userEvent.setup();
    await user.press(await screen.findByRole('button', { name: 'Take photo' }));
    await user.press(await screen.findByRole('button', { name: 'Use photo' }));

    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
    expect(mockReplace).not.toHaveBeenCalled();
  });
});
