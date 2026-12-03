import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, waitFor } from '@testing-library/react-native';
import { useObserve } from 'expo-observe';

import ProjectRoute from '@/app/(app)/projects/[id]/index';
import { projectOverviewKey } from '@/features/projects/queries';

// Regression: the client's project marked itself ready for Observe's time to interactive as soon as
// the overview arrived, while the setup read still loaded and the screen showed its skeleton.
// Found by /review of PR #11 on 2026-12-02.

type Answer = { data: unknown; error: unknown };
const mockRpc = jest.fn<(name: string, args?: Record<string, unknown>) => Promise<Answer>>();
let mockProjectRead: Promise<Answer> = new Promise(() => {});
jest.mock('@/lib/supabase', () => ({
  getSupabase: () => ({
    rpc: (name: string, args?: Record<string, unknown>) => mockRpc(name, args),
    from: () => ({ select: () => ({ eq: () => ({ single: () => mockProjectRead }) }) }),
  }),
}));
// Combined slice 1: the screen reads the person's role in the project's team.
jest.mock('@/lib/session', () => ({ useSession: () => ({ status: 'signed_in', session: { user: { id: 'client-1' } } }) }));
jest.mock('@/lib/use-online', () => ({ useOnline: () => true }));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {}, canGoBack: () => true }),
  useLocalSearchParams: () => ({ id: 'project-1' }),
}));

const project = {
  id: 'project-1',
  name: 'House at Kasoa',
  address_text: null,
  ghanapost_gps: null,
  working_days: 63,
  working_hours_start: '07:00:00',
  working_hours_end: '17:00:00',
  is_pilot: true,
  place_id: 'place-1',
  place: { name: 'Kasoa', region: 'Central', district: null },
};
// project_overview() before anyone has checked in, as site-setup.test.tsx builds it.
const crew = (id: string, name: string) => ({
  contract_id: id,
  name,
  trade_key: 'mason',
  is_site_lead: false,
  scheduled: true,
  state: 'not_in',
  in_since: null,
  out_at: null,
  far_from_site: false,
  outside_working_hours: false,
});
const overview = (anyCheckIn: boolean) => ({
  project: { id: 'project-1', name: 'House at Kasoa', status: 'active', is_pilot: true, site_pin_status: 'none', pin_version: 0, site_lead_contract_id: null },
  today: '2026-11-23',
  day: '2026-11-23',
  day_kind: 'today',
  work_starts_at: '07:00:00',
  setup: { has_site_lead: false, live_spots: 0, any_check_in: anyCheckIn },
  waiting: { pin_proposed: false, spots: [] },
  crew: [crew('contract-kofi', 'Kofi Mensah'), crew('contract-yaw', 'Yaw Boateng')],
  spots: [],
  week: [],
});

const { markInteractive } = useObserve() as unknown as { markInteractive: ReturnType<typeof jest.fn> };

const client = () => new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });

/** The overview answers at once; the setup read waits until the test lets it go. */
function overviewFirst(anyCheckIn: boolean) {
  mockRpc.mockImplementation((name) => Promise.resolve(name === 'project_overview' ? { data: overview(anyCheckIn), error: null } : { data: [], error: null }));
  let release: (answer: Answer) => void = () => {};
  mockProjectRead = new Promise((resolve) => {
    release = resolve;
  });
  return () => release({ data: project, error: null });
}

/** Waits until the overview is in the screen's cache, then lets React apply it, effects included. */
async function overviewShown(queries: QueryClient) {
  await waitFor(() => expect(queries.getQueryState(projectOverviewKey('project-1'))?.status).toBe('success'));
  await act(async () => {});
}

describe("the client's project screen, ready for Observe", () => {
  beforeEach(() => {
    mockRpc.mockReset();
    markInteractive.mockClear();
  });

  // Value: protects=time to interactive counts until the client sees the project or its setup, not
  // the skeleton; fails_when=the mark fires on the overview alone; why_new=nothing tested the
  // route's mark; seam=none; no_claim=what Observe records natively (the module is mocked)
  it('waits for the setup when the overview came first and the project is still in setup', async () => {
    const releaseSetup = overviewFirst(false);
    const queries = client();
    await render(
      <QueryClientProvider client={queries}>
        <ProjectRoute />
      </QueryClientProvider>,
    );
    await overviewShown(queries);
    expect(markInteractive).not.toHaveBeenCalled();

    await act(async () => {
      releaseSetup();
    });
    await waitFor(() => expect(markInteractive).toHaveBeenCalledTimes(1));
  });

  // Value: protects=a project past its setup marks ready as soon as its overview shows;
  // fails_when=the fix also waits for the setup read there; why_new=as above; seam=none;
  // no_claim=as above
  it('marks a project past its setup ready as soon as its overview shows', async () => {
    overviewFirst(true);
    await render(
      <QueryClientProvider client={client()}>
        <ProjectRoute />
      </QueryClientProvider>,
    );
    await waitFor(() => expect(markInteractive).toHaveBeenCalledTimes(1));
  });
});
