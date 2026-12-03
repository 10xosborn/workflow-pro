import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, userEvent, waitFor } from '@testing-library/react-native';

import PinReviewRoute from '@/app/(app)/projects/[id]/pin';

import { distanceParts, pinReviewSchema, type PinReview } from '../pin-review';
import { PinReviewScreen } from '../PinReviewScreen';

// The client checks the site pin (P3 build sheet, step 7; section 5.10; DS-17).

type Answer = Promise<{ data: unknown; error: unknown }>;
const mockRpc = jest.fn<(name: string, args?: Record<string, unknown>) => Answer>();
const mockBack = jest.fn();
// Combined slice 1: the screen reads the person's role in the project's team.
jest.mock('@/lib/session', () => ({ useSession: () => ({ status: 'signed_in', session: { user: { id: 'client-1' } } }) }));
jest.mock('@/lib/supabase', () => ({ getSupabase: () => ({ rpc: (name: string, args?: Record<string, unknown>) => mockRpc(name, args) }) }));
jest.mock('@/lib/use-online', () => ({ useOnline: () => true }));
jest.mock('expo-crypto', () => ({ randomUUID: () => 'c6000000-0000-4000-8000-000000000001' }));
jest.mock('expo-haptics', () => ({ impactAsync: () => Promise.resolve(), ImpactFeedbackStyle: { Light: 'light' } }));
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => mockBack(), canGoBack: () => true }),
  useLocalSearchParams: () => ({ id: 'project-1' }),
}));

// Kofi's proposal on Monday 23 November: 412 m from the middle of Kasoa, from 4 readings.
const proposed = {
  status: 'proposed',
  version: 1,
  accuracy_m: 6.5,
  method: 'gps',
  fix_count: 4,
  proposed_at: '2026-11-23T07:40:00+00:00',
  proposed_by: 'Kofi Mensah',
  distance_m: 412,
  area: { name: 'Kasoa', district: 'Awutu Senya East Municipal' },
  nearest: { name: 'Kasoa', district: 'Awutu Senya East Municipal', distance_m: 1240 },
  ghanapost_gps: 'CG-0397-5028',
  has_site_lead: true,
  capture_failed: false,
  crew_cluster: { distance_m: 38, check_ins: 12, people: 3 },
};
const pin = (changes: Record<string, unknown> = {}): PinReview => pinReviewSchema.parse({ ...proposed, ...changes });

describe('the pin as the client checks it', () => {
  it('words distances in metres, then kilometres', () => {
    expect(distanceParts(412.4)).toEqual({ unit: 'm', value: 412 });
    expect(distanceParts(1240)).toEqual({ unit: 'km', value: '1.2' });
  });

  it('says who proposed it and when, how far from the area it is, how accurate, and the nearest place', async () => {
    const onConfirm = jest.fn();
    await render(<PinReviewScreen view={{ status: 'ready', projectName: 'House at Kasoa', pin: pin(), working: null }} onBack={() => {}} onConfirm={onConfirm} onReject={() => {}} />);
    expect(screen.getByText('Kofi Mensah proposed the site pin on Mon 23 Nov at 07:40 Ghana time')).toBeOnTheScreen();
    expect(screen.getByText('From the middle of Kasoa')).toBeOnTheScreen();
    expect(screen.getByText('412 m')).toBeOnTheScreen();
    expect(screen.getByText('6.5 m, from 4 readings')).toBeOnTheScreen();
    expect(screen.getByText('Kasoa, 1.2 km away')).toBeOnTheScreen();
    expect(screen.getByText('CG-0397-5028')).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Confirm the pin' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('says how far the pin is from where the rest of the crew checks in, once there are 3 such check-ins', async () => {
    const { rerender } = await render(<PinReviewScreen view={{ status: 'ready', projectName: 'House at Kasoa', pin: pin(), working: null }} onBack={() => {}} />);
    expect(screen.getByText('From where the rest of the crew checks in')).toBeOnTheScreen();
    expect(screen.getByText('38 m, by 12 check-ins from 3 people in the last 14 days')).toBeOnTheScreen();

    await rerender(
      <PinReviewScreen view={{ status: 'ready', projectName: 'House at Kasoa', pin: pin({ crew_cluster: { distance_m: 9, check_ins: 3, people: 1 } }), working: null }} onBack={() => {}} />,
    );
    expect(screen.getByText('9 m, by 3 check-ins from 1 person in the last 14 days')).toBeOnTheScreen();

    await rerender(<PinReviewScreen view={{ status: 'ready', projectName: 'House at Kasoa', pin: pin({ crew_cluster: null }), working: null }} onBack={() => {}} />);
    expect(screen.getByText('Not enough check-ins by the rest of the crew to compare with yet')).toBeOnTheScreen();
  });

  it('rejecting needs a reason the site lead will see', async () => {
    const onReject = jest.fn();
    await render(<PinReviewScreen view={{ status: 'ready', projectName: 'House at Kasoa', pin: pin(), working: null }} onBack={() => {}} onConfirm={() => {}} onReject={onReject} />);
    const user = userEvent.setup();
    await user.press(screen.getByRole('link', { name: 'Not the right place? Reject it' }));
    // While rejecting, the slab's confirm steps aside.
    expect(screen.queryByRole('button', { name: 'Confirm the pin' })).toBeNull();
    await user.press(screen.getByRole('button', { name: 'Reject the pin' }));
    expect(screen.getByText("Say what's wrong, so the site lead knows.")).toBeOnTheScreen();
    expect(onReject).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByLabelText("What's wrong with it?"), '  The gate is on the other corner.  ');
    await user.press(screen.getByRole('button', { name: 'Reject the pin' }));
    expect(onReject).toHaveBeenCalledWith('The gate is on the other corner.');
  });

  it('with no pin yet, or a failed try, says so; confirmed, says so; offline, it needs signal', async () => {
    const view = (changes: Record<string, unknown>) => ({ status: 'ready' as const, projectName: 'House at Kasoa', pin: pin(changes), working: null });
    const { rerender } = await render(<PinReviewScreen view={view({ status: 'none', capture_failed: true })} onBack={() => {}} />);
    expect(screen.getByText("Kofi Mensah's phone couldn't get a good enough reading for the pin. They can try again on site.")).toBeOnTheScreen();
    await rerender(<PinReviewScreen view={view({ status: 'confirmed' })} onBack={() => {}} onConfirm={() => {}} />);
    expect(screen.getByText('The site pin is confirmed.')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Confirm the pin' })).toBeNull();
    await rerender(<PinReviewScreen view={view({})} offline onBack={() => {}} onConfirm={() => {}} />);
    expect(screen.getByRole('button', { name: "Needs signal. Try again when you're online.", disabled: true })).toBeOnTheScreen();
  });
});

function withQueries(children: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

const projectOverview = {
  project: { id: 'project-1', name: 'House at Kasoa', status: 'active', is_pilot: true, site_pin_status: 'proposed', pin_version: 1, site_lead_contract_id: 'contract-kofi' },
  today: '2026-11-23',
  day: '2026-11-23',
  day_kind: 'today',
  work_starts_at: '07:00:00',
  setup: { has_site_lead: true, live_spots: 0, any_check_in: false },
  waiting: { pin_proposed: true, spots: [] },
  crew: [],
  spots: [],
  week: [],
};

describe('the pin route', () => {
  beforeEach(() => {
    mockRpc.mockReset();
    mockBack.mockReset();
  });

  it('confirms the pin at the version shown, then goes back', async () => {
    mockRpc.mockImplementation((name) =>
      Promise.resolve(name === 'site_pin_review' ? { data: proposed, error: null } : name === 'project_overview' ? { data: projectOverview, error: null } : { data: {}, error: null }),
    );
    await render(withQueries(<PinReviewRoute />));
    await userEvent.setup().press(await screen.findByRole('button', { name: 'Confirm the pin' }));
    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
    expect(mockRpc).toHaveBeenCalledWith('confirm_site_pin', { p_id: 'project-1', p_expected_version: 1, p_command_id: 'c6000000-0000-4000-8000-000000000001' });
  });

  it('a lost race says so and reads the pin again', async () => {
    mockRpc.mockImplementation((name) =>
      Promise.resolve(
        name === 'site_pin_review'
          ? { data: proposed, error: null }
          : name === 'project_overview'
            ? { data: projectOverview, error: null }
            : { data: null, error: { code: 'state_changed', message: 'state_changed' } },
      ),
    );
    await render(withQueries(<PinReviewRoute />));
    await userEvent.setup().press(await screen.findByRole('button', { name: 'Confirm the pin' }));
    expect(await screen.findByText('This changed since you opened it. Check it again.')).toBeOnTheScreen();
    await waitFor(() => expect(mockRpc.mock.calls.filter(([name]) => name === 'site_pin_review').length).toBeGreaterThanOrEqual(2));
    expect(mockBack).not.toHaveBeenCalled();
  });
});
