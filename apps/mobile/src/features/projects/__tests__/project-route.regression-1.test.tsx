import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react-native';

import ProjectRoute from '@/app/(app)/projects/[id]/index';

// Regression: ISSUE-002, the client's project screen hid a failed read of the site record
// (project_overview) behind P2's crew fact, with no error and no Try again (P3 build sheet, step 7;
// DS-12). Found by /qa on 2026-11-28.
// Report: .gstack/qa-reports/run-20261128T033757Z/qa-report-127.0.0.1-2026-11-28.md

type Answer = Promise<{ data: unknown; error: unknown }>;
const mockRpc = jest.fn<(name: string, args?: Record<string, unknown>) => Answer>();
let mockOnline = true;
const mockProject = {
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
jest.mock('@/lib/supabase', () => ({
  getSupabase: () => ({
    rpc: (name: string, args?: Record<string, unknown>) => mockRpc(name, args),
    from: () => ({ select: () => ({ eq: () => ({ single: () => Promise.resolve({ data: mockProject, error: null }) }) }) }),
  }),
}));
// Combined slice 1: the screen reads the person's role in the project's team.
jest.mock('@/lib/session', () => ({ useSession: () => ({ status: 'signed_in', session: { user: { id: 'client-1' } } }) }));
jest.mock('@/lib/use-online', () => ({ useOnline: () => mockOnline }));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {}, canGoBack: () => true }),
  useLocalSearchParams: () => ({ id: 'project-1' }),
}));

// The crew has joined (P2), so the screen should be on the site record's setup.
const crewRow = (id: string, name: string) => ({
  id,
  name_given: name,
  trade_key: 'mason',
  pay_basis: 'weekly',
  weekly_wage_pesewas: 45000,
  daily_rate_pesewas: null,
  status: 'confirmed',
  expires_at: '2026-12-30T00:00:00Z',
  contract_status: 'active',
  superseded: false,
});

function withQueries(children: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

// Waits until the overview has failed for good: useProjectOverview tries twice, then React settles.
async function overviewSettled() {
  await waitFor(() => expect(mockRpc.mock.calls.filter(([name]) => name === 'project_overview')).toHaveLength(2), { timeout: 3000 });
  await new Promise((resolve) => setTimeout(resolve, 200));
}

const answers = (overview: { data: unknown; error: unknown }) =>
  mockRpc.mockImplementation((name) =>
    Promise.resolve(name === 'project_crew' ? { data: [crewRow('invite-kofi', 'Kofi Mensah'), crewRow('invite-yaw', 'Yaw Boateng')], error: null } : overview),
  );

describe("the client's project screen when the site record can't be read", () => {
  beforeEach(() => {
    mockRpc.mockReset();
    mockOnline = true;
  });

  it('online, a failed read shows the error state with Try again, not the crew fact', async () => {
    answers({ data: null, error: { code: 'XX000', message: 'project_overview failed' } });
    await render(withQueries(<ProjectRoute />));
    // useProjectOverview retries once (about a second) before it reports the failure.
    expect(await screen.findByRole('button', { name: 'Try again' }, { timeout: 3000 })).toBeOnTheScreen();
    expect(screen.queryByText('Your whole crew has joined')).toBeNull();
  });

  it("before anyone has joined, P2's screen doesn't depend on the site record", async () => {
    mockRpc.mockImplementation((name) =>
      Promise.resolve(
        name === 'project_crew'
          ? { data: [{ ...crewRow('invite-kofi', 'Kofi Mensah'), status: 'pending', contract_status: null }], error: null }
          : { data: null, error: { code: 'XX000', message: 'project_overview failed' } },
      ),
    );
    await render(withQueries(<ProjectRoute />));
    await overviewSettled();
    expect(screen.getByText('Crew invited · waiting for them to join')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('offline, the saved copy stays readable rather than an error', async () => {
    mockOnline = false;
    answers({ data: null, error: { code: '', message: 'TypeError: Failed to fetch' } });
    await render(withQueries(<ProjectRoute />));
    await overviewSettled();
    expect(screen.getByText('Your whole crew has joined')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });
});
