import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import EditProjectRoute from '@/app/(app)/projects/[id]/edit';
import ProjectRoute from '@/app/(app)/projects/[id]/index';
import PinReviewRoute from '@/app/(app)/projects/[id]/pin';
import SiteLeadRoute from '@/app/(app)/projects/[id]/site-lead';

// Regression: with teams (combined slice 1), the project screen offered everyone the owner's
// actions, which the database then refused: a hiring manager saw "Name the site lead" and a site
// supervisor every change. Found by /review of PR #13 on 2026-12-03; the owner chose to fix it in
// the slice. Each role now sees only what section 8 lets it do.

type Row = Record<string, unknown>;
type Answer = Promise<{ data: unknown; error: unknown }>;
const mockRpc = jest.fn<(name: string, args?: Row) => Answer>();
const mockRedirect = jest.fn();
let mockRole: string | null = 'owner';

const project = {
  id: 'project-1',
  org_id: 'org-1',
  name: 'House at Kasoa',
  address_text: null,
  ghanapost_gps: null,
  working_days: 63,
  working_hours_start: '07:00:00',
  working_hours_end: '17:00:00',
  end_date: null,
  is_pilot: true,
  place_id: 'place-1',
  place: { name: 'Kasoa', region: 'Central', district: null },
};

jest.mock('@/lib/supabase', () => ({
  getSupabase: () => ({
    rpc: (name: string, args?: Row) => mockRpc(name, args),
    from: (table: string) => {
      // The caller's own team row, as org_members_select lets them read it.
      if (table === 'org_members') {
        const membership = { maybeSingle: () => Promise.resolve({ data: mockRole ? { role: mockRole } : null, error: null }) };
        return { select: () => ({ eq: () => ({ eq: () => ({ eq: () => membership }) }) }) };
      }
      return { select: () => ({ eq: () => ({ single: () => Promise.resolve({ data: project, error: null }) }) }) };
    },
  }),
}));
jest.mock('@/lib/session', () => ({ useSession: () => ({ status: 'signed_in', session: { user: { id: 'member-1' } } }) }));
jest.mock('@/lib/use-online', () => ({ useOnline: () => true }));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {}, canGoBack: () => true }),
  useLocalSearchParams: () => ({ id: 'project-1' }),
  Redirect: ({ href }: { href: unknown }) => {
    mockRedirect(href);
    return null;
  },
}));

// The crew has joined and nobody has checked in, so the project waits for its site lead.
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
const overviewCrew = (id: string, name: string) => ({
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
const overview = {
  project: { id: 'project-1', name: 'House at Kasoa', status: 'active', is_pilot: true, site_pin_status: 'none', pin_version: 0, site_lead_contract_id: null },
  today: '2026-11-23',
  day: '2026-11-23',
  day_kind: 'today',
  work_starts_at: '07:00:00',
  setup: { has_site_lead: false, live_spots: 0, any_check_in: false },
  waiting: { pin_proposed: false, spots: [] },
  crew: [overviewCrew('contract-kofi', 'Kofi Mensah'), overviewCrew('contract-yaw', 'Yaw Boateng')],
  spots: [],
  week: [],
};

function withQueries(children: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  mockRpc.mockReset();
  mockRpc.mockImplementation((name) =>
    Promise.resolve(
      name === 'project_crew'
        ? { data: [crewRow('invite-kofi', 'Kofi Mensah'), crewRow('invite-yaw', 'Yaw Boateng')], error: null }
        : name === 'project_overview'
          ? { data: overview, error: null }
          : { data: null, error: null },
    ),
  );
  mockRedirect.mockReset();
  mockRole = 'owner';
});

/** The screen once the site lead step and the person's role are in. */
async function shown() {
  await render(withQueries(<ProjectRoute />));
  expect(await screen.findByText('Name a site lead from your crew')).toBeOnTheScreen();
}

describe("a project's actions by role", () => {
  it('offers the owner every change, the site lead first', async () => {
    await shown();
    expect(await screen.findByRole('button', { name: 'Name the site lead' })).toBeOnTheScreen();
    expect(screen.getByTestId('project-change-details')).toBeOnTheScreen();
  });

  it("offers a hiring manager the details, but not the site lead, which the owner or an admin names", async () => {
    mockRole = 'hiring_manager';
    await shown();
    await waitFor(() => expect(screen.getByTestId('project-change-details')).toBeOnTheScreen());
    expect(screen.queryByRole('button', { name: 'Name the site lead' })).toBeNull();
  });

  it('shows a site supervisor the project without changes', async () => {
    mockRole = 'site_supervisor';
    await shown();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByRole('button', { name: 'Name the site lead' })).toBeNull();
    expect(screen.queryByTestId('project-change-details')).toBeNull();
  });

  it('sends a hiring manager who opens the site pin or the site lead back to the project', async () => {
    mockRole = 'hiring_manager';
    const back = { pathname: '/projects/[id]', params: { id: 'project-1' } };
    const pin = await render(withQueries(<PinReviewRoute />));
    await waitFor(() => expect(mockRedirect).toHaveBeenCalledWith(back));
    await pin.unmount();
    mockRedirect.mockReset();
    await render(withQueries(<SiteLeadRoute />));
    await waitFor(() => expect(mockRedirect).toHaveBeenCalledWith(back));
  });

  it('sends a site supervisor who opens the details back to the project', async () => {
    mockRole = 'site_supervisor';
    await render(withQueries(<EditProjectRoute />));
    await waitFor(() => expect(mockRedirect).toHaveBeenCalledWith({ pathname: '/projects/[id]', params: { id: 'project-1' } }));
  });
});
