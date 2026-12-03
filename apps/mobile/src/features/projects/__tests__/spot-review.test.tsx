import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, userEvent, waitFor } from '@testing-library/react-native';
import { View } from 'react-native';

import SpotReviewRoute from '@/app/(app)/projects/[id]/spots/[spotId]/review';

import { decisionCall, spotReviewSchema, type SpotReview } from '../spot-review';
import { SpotReviewScreen } from '../SpotReviewScreen';

// The client decides on photo spots (P3 build sheet, step 7; section 5.10).

type Answer = Promise<{ data: unknown; error: unknown }>;
const mockRpc = jest.fn<(name: string, args?: Record<string, unknown>) => Answer>();
const mockBack = jest.fn();
let mockSpotId = 'front';
// Combined slice 1: the screen reads the person's role in the project's team.
jest.mock('@/lib/session', () => ({ useSession: () => ({ status: 'signed_in', session: { user: { id: 'client-1' } } }) }));
jest.mock('@/lib/supabase', () => ({
  getSupabase: () => ({
    rpc: (name: string, args?: Record<string, unknown>) => mockRpc(name, args),
    storage: { from: () => ({ createSignedUrl: (path: string) => Promise.resolve({ data: { signedUrl: `https://example.test/${path}` }, error: null }) }) },
  }),
}));
jest.mock('@/lib/use-online', () => ({ useOnline: () => true }));
jest.mock('expo-crypto', () => ({ randomUUID: () => 'c7000000-0000-4000-8000-000000000001' }));
jest.mock('expo-haptics', () => ({ impactAsync: () => Promise.resolve(), ImpactFeedbackStyle: { Light: 'light' } }));
jest.mock('expo-image', () => {
  const { View: Box } = require('react-native');
  return { Image: ({ source }: { source: { uri: string } }) => <Box testID={`image ${source.uri}`} /> };
});
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => mockBack(), canGoBack: () => true }),
  useLocalSearchParams: () => ({ id: 'project-1', spotId: mockSpotId }),
}));

// Front wall proposed with its reference photo; Back wall live, with a new reference waiting; Gate live.
const proposedRow = {
  spot_id: 'front',
  name: 'Front wall',
  status: 'proposed',
  current: null,
  waiting: { reference_id: 'ref-1', photo_id: 'photo-1', path: 'projects/p/spots/front/photo-1.jpg', device_at: '2026-11-23T07:40:00+00:00', taken_by: 'Kofi Mensah' },
};
const rebaseRow = {
  spot_id: 'back',
  name: 'Back wall',
  status: 'live',
  current: { photo_id: 'photo-0', path: 'projects/p/spots/back/photo-0.jpg', valid_from: '2026-11-16T09:00:00+00:00' },
  waiting: { reference_id: 'ref-2', photo_id: 'photo-2', path: 'projects/p/spots/back/photo-2.jpg', device_at: '2026-11-23T08:10:00+00:00', taken_by: 'Kofi Mensah' },
};
const liveRow = { spot_id: 'gate', name: 'Gate', status: 'live', current: { photo_id: 'photo-3', path: 'projects/p/spots/gate/photo-3.jpg', valid_from: null }, waiting: null };
const spot = (row: object): SpotReview => spotReviewSchema.parse(row);

describe("the client's decisions on a spot", () => {
  it('calls each command with the state the screen showed', () => {
    expect(decisionCall(spot(proposedRow), { kind: 'approve-spot' }, 'cmd')).toEqual({ fn: 'approve_photo_spot', args: { p_id: 'front', p_expected_status: 'proposed', p_command_id: 'cmd' } });
    expect(decisionCall(spot(proposedRow), { kind: 'reject-spot', reason: 'Too dark' }, 'cmd').args).toEqual({ p_id: 'front', p_expected_status: 'proposed', p_command_id: 'cmd', p_reason: 'Too dark' });
    expect(decisionCall(spot(rebaseRow), { kind: 'approve-reference' }, 'cmd')).toEqual({ fn: 'approve_spot_reference', args: { p_id: 'ref-2', p_expected_status: 'proposed', p_command_id: 'cmd' } });
    expect(decisionCall(spot(liveRow), { kind: 'retire', reason: 'Finished' }, 'cmd')).toEqual({ fn: 'retire_photo_spot', args: { p_id: 'gate', p_expected_status: 'live', p_command_id: 'cmd', p_reason: 'Finished' } });
  });
});

const photo = (path: string | null) => <View testID={`photo ${path}`} />;

describe('SpotReviewScreen', () => {
  it('a proposed spot shows its reference photo, who took it, and approves from the slab', async () => {
    const onDecide = jest.fn();
    await render(<SpotReviewScreen view={{ status: 'ready', projectName: 'House at Kasoa', spot: spot(proposedRow), working: null }} renderPhoto={photo} onBack={() => {}} onDecide={onDecide} />);
    expect(screen.getByTestId('photo projects/p/spots/front/photo-1.jpg')).toBeOnTheScreen();
    expect(screen.getByText('Mon 23 Nov · 07:40 Ghana time · Kofi Mensah · reference photo')).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Approve the spot' }));
    expect(onDecide).toHaveBeenCalledWith({ kind: 'approve-spot' });
  });

  it('a proposed spot whose photo never arrived can still be turned down', async () => {
    await render(<SpotReviewScreen view={{ status: 'ready', projectName: 'House at Kasoa', spot: spot({ ...proposedRow, waiting: null }), working: null }} renderPhoto={photo} onBack={() => {}} onDecide={() => {}} />);
    expect(screen.getByText("The site lead's reference photo for this spot is still on its way.")).toBeOnTheScreen();
    expect(screen.getByRole('link', { name: 'Not a good spot? Reject it' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Approve the spot' })).toBeNull();
  });

  it('rejecting needs a reason', async () => {
    const onDecide = jest.fn();
    await render(<SpotReviewScreen view={{ status: 'ready', projectName: 'House at Kasoa', spot: spot(proposedRow), working: null }} renderPhoto={photo} onBack={() => {}} onDecide={onDecide} />);
    const user = userEvent.setup();
    await user.press(screen.getByRole('link', { name: 'Not a good spot? Reject it' }));
    await user.press(screen.getByRole('button', { name: 'Reject the spot' }));
    expect(screen.getByText('Say why, so the site lead knows.')).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByLabelText("What's wrong with it? The site lead sees this."), 'Behind the water tank, too dark.');
    await user.press(screen.getByRole('button', { name: 'Reject the spot' }));
    expect(onDecide).toHaveBeenCalledWith({ kind: 'reject-spot', reason: 'Behind the water tank, too dark.' });
  });

  it("a live spot's new reference shows beside the one it has, and a live spot can be retired", async () => {
    const onDecide = jest.fn();
    const { rerender } = await render(
      <SpotReviewScreen view={{ status: 'ready', projectName: 'House at Kasoa', spot: spot(rebaseRow), working: null }} renderPhoto={photo} onBack={() => {}} onDecide={onDecide} />,
    );
    expect(screen.getByTestId('photo projects/p/spots/back/photo-2.jpg')).toBeOnTheScreen();
    expect(screen.getByTestId('photo projects/p/spots/back/photo-0.jpg')).toBeOnTheScreen();
    // Each photo carries its proof strip (FINDING-005, /design-review on 2026-11-28).
    expect(screen.getByText('Mon 23 Nov · 08:10 Ghana time · Kofi Mensah · reference photo')).toBeOnTheScreen();
    expect(screen.getByText('Reference photo since Mon 16 Nov')).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Use the new reference' }));
    expect(onDecide).toHaveBeenLastCalledWith({ kind: 'approve-reference' });

    await rerender(<SpotReviewScreen view={{ status: 'ready', projectName: 'House at Kasoa', spot: spot(liveRow), working: null }} renderPhoto={photo} onBack={() => {}} onDecide={onDecide} />);
    expect(screen.getByText('Live · photographed every working day')).toBeOnTheScreen();
    const user = userEvent.setup();
    await user.press(screen.getByRole('link', { name: 'Retire this spot' }));
    await fireEvent.changeText(screen.getByLabelText('Why stop photographing it? Your crew sees this.'), 'The wall is finished.');
    await user.press(screen.getByRole('button', { name: 'Retire the spot' }));
    expect(onDecide).toHaveBeenLastCalledWith({ kind: 'retire', reason: 'The wall is finished.' });
  });
});

function withQueries(children: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

describe('the spot route', () => {
  beforeEach(() => {
    mockRpc.mockReset();
    mockBack.mockReset();
    mockSpotId = 'front';
  });

  it('approves the proposed spot, shown with its photo by a signed link, then goes back', async () => {
    mockRpc.mockImplementation((name) => Promise.resolve(name === 'spot_reviews' ? { data: [proposedRow, rebaseRow, liveRow], error: null } : { data: name === 'project_overview' ? null : {}, error: null }));
    await render(withQueries(<SpotReviewRoute />));
    expect(await screen.findByTestId('image https://example.test/projects/p/spots/front/photo-1.jpg')).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Approve the spot' }));
    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
    expect(mockRpc).toHaveBeenCalledWith('approve_photo_spot', { p_id: 'front', p_expected_status: 'proposed', p_command_id: 'c7000000-0000-4000-8000-000000000001' });
  });

  it('a spot decided elsewhere says so', async () => {
    mockSpotId = 'gone';
    mockRpc.mockImplementation((name) => Promise.resolve(name === 'spot_reviews' ? { data: [liveRow], error: null } : { data: null, error: null }));
    await render(withQueries(<SpotReviewRoute />));
    expect(await screen.findByText("This photo spot has been decided on, or isn't on the project any more.")).toBeOnTheScreen();
  });
});
