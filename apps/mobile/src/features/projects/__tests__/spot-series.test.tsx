import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, userEvent, waitFor } from '@testing-library/react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import SpotSeriesRoute from '@/app/(app)/projects/[id]/spots/[spotId]/index';

import { spotDaysSchema, spotSeriesOf, type SpotDaysPage } from '../spot-series';

// One spot, day by day, on real data (P3 build sheet, step 7; spot_days()).

type Answer = Promise<{ data: unknown; error: unknown }>;
const mockRpc = jest.fn<(name: string, args?: Record<string, unknown>) => Answer>();
const mockSign = jest.fn<(path: string) => Answer>();
let mockDay: string | undefined;
let mockOnline = true;
jest.mock('@/lib/supabase', () => ({
  getSupabase: () => ({
    rpc: (name: string, args?: Record<string, unknown>) => mockRpc(name, args),
    storage: { from: () => ({ createSignedUrl: (path: string) => mockSign(path) }) },
  }),
}));
jest.mock('@/lib/use-online', () => ({ useOnline: () => mockOnline }));
jest.mock('expo-haptics', () => ({ selectionAsync: () => Promise.resolve(), impactAsync: () => Promise.resolve(), ImpactFeedbackStyle: { Light: 'light' } }));
jest.mock('expo-image', () => {
  const { View: Box } = require('react-native');
  return { Image: ({ source }: { source: { uri: string } }) => <Box testID={`image ${source.uri}`} /> };
});
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {}, canGoBack: () => true }),
  useLocalSearchParams: () => ({ id: 'project-1', spotId: 'front', day: mockDay }),
}));

// Front wall at Kasoa, Monday 23 to Friday 27 November: Kofi's photos, one being checked on Tuesday,
// none on Wednesday, one kept flagged on Friday.
const checkIn = (at: string, pin: 'confirmed' | null = 'confirmed') => ({
  device_at: at,
  distance_m: pin ? 3.2 : null,
  accuracy_m: 6,
  pin_status: pin,
  pin_method: pin ? 'gps' : null,
  pin_moved_on: null,
});
const photo = (id: string, state: 'counts' | 'held' | 'doesnt_count', at: string, changes: Record<string, unknown> = {}) => ({
  photo_id: id,
  path: `contract-kofi/${id}.jpg`,
  device_at: at,
  received_at: at,
  caption: null,
  state,
  reviewed: false,
  worker_name: 'Kofi',
  check_in: checkIn(at.replace(/T\d\d:\d\d/, 'T07:20')),
  ...changes,
});
const monday = photo('p-mon', 'counts', '2026-11-23T09:00:00+00:00', { check_in: checkIn('2026-11-23T07:20:00+00:00', null) });
const latestPage = {
  project: { id: 'project-1', name: 'House at Kasoa' },
  spot: { id: 'front', name: 'Front wall', position: 1, live_spots: 2 },
  today: '2026-11-27',
  earlier: true,
  days: [
    { day: '2026-11-26', scheduled: true, photo: photo('p-thu', 'counts', '2026-11-26T11:00:00+00:00') },
    { day: '2026-11-27', scheduled: true, photo: photo('p-fri', 'doesnt_count', '2026-11-27T09:00:00+00:00') },
  ],
  first: { day: '2026-11-23', photo: monday },
  // Over the whole run: Tuesday, in the older page, has a photo being checked.
  totals: { scheduled: 5, photographed: 2, held: 1 },
};
const olderPage = {
  ...latestPage,
  earlier: false,
  days: [
    { day: '2026-11-23', scheduled: true, photo: monday },
    // Taken on Tuesday at 15:00, sent on Wednesday morning, accepted in review.
    { day: '2026-11-24', scheduled: true, photo: photo('p-tue', 'counts', '2026-11-24T15:00:00+00:00', { received_at: '2026-11-25T07:00:00+00:00', reviewed: true }) },
    { day: '2026-11-25', scheduled: true, photo: null },
  ],
};
const page = (data: unknown): SpotDaysPage => spotDaysSchema.parse(data);

describe('the series from spot_days()', () => {
  it('lays the pages out oldest first, each day by its photo', () => {
    const series = spotSeriesOf([page(latestPage), page(olderPage)], 'America/Detroit', new Date('2026-11-27T10:30:00Z'));

    expect(series.days.map((entry) => `${entry.date} ${entry.kind}`)).toEqual([
      '2026-11-23T12:00:00Z photo',
      '2026-11-24T12:00:00Z photo',
      '2026-11-25T12:00:00Z none',
      '2026-11-26T12:00:00Z photo',
      '2026-11-27T12:00:00Z doesnt-count',
    ]);
    expect(series.earlier).toBe(false);
    expect({ position: series.position, count: series.spotsCount, totals: series.totals }).toEqual({ position: 1, count: 2, totals: { scheduled: 5, photographed: 2, held: 1 } });
  });

  it('carries what each proof strip says, and marks a photo received on a later day and reviewed', () => {
    const [mon, tue, , thu] = spotSeriesOf([page(latestPage), page(olderPage)], 'Africa/Accra', new Date('2026-11-27T10:30:00Z')).days;

    expect(mon?.kind === 'photo' && mon.photo).toMatchObject({ photoId: 'p-mon', pin: 'none', by: 'Kofi' });
    expect(tue?.kind === 'photo' && tue.photo.late).toEqual({ receivedAt: '2026-11-25T07:00:00+00:00' });
    expect(thu?.kind === 'photo' && thu.photo).toMatchObject({ path: 'contract-kofi/p-thu.jpg', metres: 3, accuracy: 6, pin: 'confirmed', checkInAt: '2026-11-26T07:20:00+00:00' });
    expect(thu?.kind === 'photo' && thu.photo.late).toBeUndefined();
  });

  it('with only the latest page read, says earlier days are to come', () => {
    const series = spotSeriesOf([page(latestPage)], 'Africa/Accra', new Date('2026-11-27T10:30:00Z'));

    expect(series.earlier).toBe(true);
    expect(series.first).toMatchObject({ date: '2026-11-23T12:00:00Z', photo: { photoId: 'p-mon' } });
  });
});

const overview = {
  project: { id: 'project-1', name: 'House at Kasoa', status: 'active', is_pilot: true, site_pin_status: 'confirmed', pin_version: 1, site_lead_contract_id: 'contract-kofi' },
  today: '2026-11-27',
  day: '2026-11-27',
  day_kind: 'today',
  work_starts_at: '07:00:00',
  setup: { has_site_lead: true, live_spots: 2, any_check_in: true },
  waiting: { pin_proposed: false, spots: [] },
  crew: [],
  spots: [{ spot_id: 'front', name: 'Front wall', reference: null, photo: null }],
  week: [],
};
const answer = (data: unknown): Answer => Promise.resolve({ data, error: null });

function showRoute() {
  // The reads retry once, as on a phone, but without the wait.
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, retryDelay: 0, gcTime: Infinity } } });
  return render(
    <QueryClientProvider client={client}>
      <GestureHandlerRootView>
        <SpotSeriesRoute />
      </GestureHandlerRootView>
    </QueryClientProvider>,
  );
}

describe('the spot series route', () => {
  beforeEach(() => {
    mockRpc.mockReset();
    mockSign.mockReset();
    mockSign.mockImplementation((path) => answer({ signedUrl: `https://example.test/${path}` }));
    mockDay = '2026-11-26';
    mockOnline = true;
    mockRpc.mockImplementation((name, args) => {
      if (name === 'project_overview') return answer(overview);
      if (name === 'spot_days') return answer(args?.p_before === '2026-11-26' ? olderPage : latestPage);
      return Promise.resolve({ data: null, error: { message: `unexpected ${name}` } });
    });
  });

  it("opens on the project screen's day, with that day's photo", async () => {
    await showRoute();

    expect(await screen.findByText('Thu 26 Nov · 11:00 Ghana time · Kofi · during the 07:20 check-in · 3 m from the site pin · ±6 m')).toBeOnTheScreen();
    expect(mockRpc).toHaveBeenCalledWith('spot_days', { p_spot_id: 'front' });
    // The day's photo in its frame and beside the first one in the comparison.
    expect(await screen.findAllByTestId('image https://example.test/contract-kofi/p-thu.jpg')).toHaveLength(2);
    expect(screen.getByText('Photographed on 2 of 5 scheduled days')).toBeOnTheScreen();
    // Tuesday's photo is being checked, in a page not read yet: the server's count says so.
    expect(screen.getByText("1 day's photo is being checked, so it isn't counted yet.")).toBeOnTheScreen();
  });

  it('reads the days before the first one shown, on asking', async () => {
    await showRoute();

    await userEvent.setup().press(await screen.findByRole('button', { name: 'Show earlier days' }));

    expect(await screen.findByRole('button', { name: 'No photo on Wed 25 Nov' })).toBeOnTheScreen();
    expect(mockRpc).toHaveBeenCalledWith('spot_days', { p_spot_id: 'front', p_before: '2026-11-26' });
    expect(screen.queryByRole('button', { name: 'Show earlier days' })).toBeNull();
  });

  it("a photo whose link can't be had says so, and tries again", async () => {
    mockSign.mockImplementation(() => Promise.resolve({ data: null, error: { message: 'offline' } }));
    await showRoute();

    expect((await screen.findAllByText("This photo couldn't load."))[0]).toBeOnTheScreen();
    const signs = mockSign.mock.calls.length;
    mockSign.mockImplementation((path) => answer({ signedUrl: `https://example.test/${path}` }));
    await userEvent.setup().press(screen.getAllByRole('button', { name: 'Try again' })[0] as never);

    await waitFor(() => expect(mockSign.mock.calls.length).toBeGreaterThan(signs));
    expect(await screen.findAllByTestId('image https://example.test/contract-kofi/p-thu.jpg')).not.toHaveLength(0);
  });

  it('offline with nothing read yet, says to check the signal rather than load forever', async () => {
    mockOnline = false;
    mockRpc.mockImplementation((name) => (name === 'project_overview' ? answer(overview) : new Promise<never>(() => {})));
    await showRoute();

    expect(await screen.findByText("These photos couldn't load. Check your signal, then try again.")).toBeOnTheScreen();
  });

  it("when the days can't load, says so under the spot's name and tries again", async () => {
    mockDay = undefined;
    mockRpc.mockImplementation((name) => (name === 'project_overview' ? answer(overview) : Promise.resolve({ data: null, error: { message: 'offline' } })));
    await showRoute();

    expect(await screen.findByText("These photos couldn't load. Check your signal, then try again.")).toBeOnTheScreen();
    expect(await screen.findByText('Front wall')).toBeOnTheScreen();
    mockRpc.mockImplementation((name) => answer(name === 'project_overview' ? overview : latestPage));
    await userEvent.setup().press(screen.getByRole('button', { name: 'Try again' }));

    // With no day asked for, it opens on the latest day with a photo: Friday's, which doesn't count.
    expect(await screen.findByText('Fri 27 Nov · 09:00 Ghana time · Kofi · during the 07:20 check-in · 3 m from the site pin · ±6 m')).toBeOnTheScreen();
    expect(screen.getAllByText("Doesn't count").length).toBeGreaterThan(0);
  });
});
