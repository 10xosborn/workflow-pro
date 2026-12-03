import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, userEvent, waitFor } from '@testing-library/react-native';

import SiteLeadRoute from '@/app/(app)/projects/[id]/site-lead';
import type { TabItem } from '@/components/TabBar';
import { projectStates } from '@/dev/fixtures/projects';

import { projectOverviewSchema, siteSetupStep, type ProjectOverviewData } from '../project-overview';
import { ProjectSetupScreen } from '../ProjectSetupScreen';

// The site record's setup on the client's project screen (P3 build sheet, step 7; section 14's
// setup sequence), and the site-lead setting (SR-17).

type Answer = Promise<{ data: unknown; error: unknown }>;
const mockRpc = jest.fn<(name: string, args?: Record<string, unknown>) => Answer>();
const mockBack = jest.fn();
// Combined slice 1: the screen reads the person's role in the project's team.
jest.mock('@/lib/session', () => ({ useSession: () => ({ status: 'signed_in', session: { user: { id: 'client-1' } } }) }));
jest.mock('@/lib/supabase', () => ({ getSupabase: () => ({ rpc: (name: string, args?: Record<string, unknown>) => mockRpc(name, args) }) }));
jest.mock('@/lib/use-online', () => ({ useOnline: () => true }));
jest.mock('expo-crypto', () => ({ randomUUID: () => 'c5000000-0000-4000-8000-000000000001' }));
jest.mock('expo-haptics', () => ({ impactAsync: () => Promise.resolve(), ImpactFeedbackStyle: { Light: 'light' } }));
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => mockBack(), canGoBack: () => true }),
  useLocalSearchParams: () => ({ id: 'project-1' }),
}));

// project_overview() for the client on Monday 23 November, before anyone has checked in.
const crew = (id: string, name: string, lead = false) => ({
  contract_id: id,
  name,
  trade_key: 'mason',
  is_site_lead: lead,
  scheduled: true,
  state: 'not_in',
  in_since: null,
  out_at: null,
  far_from_site: false,
  outside_working_hours: false,
});
const base = {
  project: { id: 'project-1', name: 'House at Kasoa', status: 'active', is_pilot: true, site_pin_status: 'none', pin_version: 0, site_lead_contract_id: null },
  today: '2026-11-23',
  day: '2026-11-23',
  day_kind: 'today',
  work_starts_at: '07:00:00',
  setup: { has_site_lead: false, live_spots: 0, any_check_in: false },
  waiting: { pin_proposed: false, spots: [] },
  crew: [crew('contract-kofi', 'Kofi Mensah'), crew('contract-yaw', 'Yaw Boateng')],
  spots: [],
  week: [],
};
const overview = (changes: Record<string, unknown> = {}): ProjectOverviewData => projectOverviewSchema.parse({ ...base, ...changes });
const led = (changes: Record<string, unknown> = {}) =>
  overview({
    project: { ...base.project, site_lead_contract_id: 'contract-kofi', ...((changes.project as object) ?? {}) },
    setup: { ...base.setup, has_site_lead: true, ...((changes.setup as object) ?? {}) },
    crew: [crew('contract-kofi', 'Kofi Mensah', true), crew('contract-yaw', 'Yaw Boateng')],
    waiting: changes.waiting ?? base.waiting,
  });

describe('the site record setup sequence', () => {
  it('names the site lead, then the pin, the spots and the first check-in, what waits for the client first', () => {
    expect(siteSetupStep(overview())).toEqual({ kind: 'name-site-lead' });
    expect(siteSetupStep(led())).toEqual({ kind: 'waiting-for-pin', lead: 'Kofi Mensah' });
    expect(siteSetupStep(led({ project: { site_pin_status: 'proposed' }, waiting: { pin_proposed: true, spots: [] } }))).toEqual({ kind: 'pin-proposed', lead: 'Kofi Mensah' });
    const spotWaiting = { pin_proposed: false, spots: [{ spot_id: 'front', name: 'Front wall', reference_id: 'ref-1', rebase: false }] };
    expect(siteSetupStep(led({ project: { site_pin_status: 'confirmed' }, waiting: spotWaiting }))).toEqual({ kind: 'spot-proposed', spotId: 'front', spot: 'Front wall', lead: 'Kofi Mensah' });
    // A spot waiting for the client comes before waiting on the pin.
    expect(siteSetupStep(led({ waiting: spotWaiting }))).toMatchObject({ kind: 'spot-proposed' });
    expect(siteSetupStep(led({ project: { site_pin_status: 'confirmed' } }))).toEqual({ kind: 'waiting-for-spots', lead: 'Kofi Mensah' });
    expect(siteSetupStep(led({ project: { site_pin_status: 'confirmed' }, setup: { live_spots: 2 } }))).toEqual({ kind: 'waiting-for-check-in' });
    expect(siteSetupStep(led({ setup: { any_check_in: true } }))).toEqual({ kind: 'done' });
  });
});

const tabs: TabItem[] = [
  { key: 'projects', label: 'Projects', icon: 'house', active: true, onPress: () => {} },
  { key: 'account', label: 'Account', icon: 'user-circle', onPress: () => {} },
];
const allJoined = (projectStates['setup-all-joined'] as { view: Parameters<typeof ProjectSetupScreen>[0]['view'] }).view;

describe('ProjectSetupScreen with the site record', () => {
  it('once the crew has joined, the slab asks the client to name the site lead', async () => {
    const onSlabAction = jest.fn();
    await render(<ProjectSetupScreen view={allJoined} tabs={tabs} site={{ step: { kind: 'name-site-lead' }, lead: null }} onSlabAction={onSlabAction} onChangeSiteLead={() => {}} />);
    expect(screen.getByText('Name a site lead from your crew')).toBeOnTheScreen();
    expect(screen.getByText('No site lead yet')).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Name the site lead' }));
    expect(onSlabAction).toHaveBeenCalledTimes(1);
  });

  // FINDING-008 (/design-review, 2026-11-28): "Name the site lead" was on the screen twice.
  it("naming the site lead is the slab's action alone; afterwards the section changes it", async () => {
    const screenWith = (site: Parameters<typeof ProjectSetupScreen>[0]['site']) => (
      <ProjectSetupScreen view={allJoined} tabs={tabs} site={site} onSlabAction={() => {}} onChangeSiteLead={() => {}} />
    );
    const { rerender } = await render(screenWith({ step: { kind: 'name-site-lead' }, lead: null }));
    expect(screen.getByRole('button', { name: 'Name the site lead' })).toBeOnTheScreen();
    expect(screen.queryByRole('link', { name: 'Name the site lead' })).toBeNull();
    await rerender(screenWith({ step: { kind: 'waiting-for-pin', lead: 'Kofi Mensah' }, lead: 'Kofi Mensah' }));
    expect(screen.getByRole('link', { name: 'Change the site lead' })).toBeOnTheScreen();
    // Set up, then the site lead's contract ended: the section names a new one.
    await rerender(screenWith({ step: { kind: 'done' }, lead: null }));
    expect(screen.getByRole('link', { name: 'Name the site lead' })).toBeOnTheScreen();
  });

  it('waiting on the site lead is a fact with no orange action', async () => {
    await render(
      <ProjectSetupScreen view={allJoined} tabs={tabs} site={{ step: { kind: 'waiting-for-pin', lead: 'Kofi Mensah' }, lead: 'Kofi Mensah' }} onSlabAction={() => {}} />,
    );
    expect(screen.getByText('Waiting for Kofi Mensah to place the site pin')).toBeOnTheScreen();
    expect(screen.getByText('Kofi Mensah is the site lead')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Check the site pin' })).toBeNull();
  });

  it('a proposed pin or spot gets its check from the slab', async () => {
    const onSlabAction = jest.fn();
    const { rerender } = await render(
      <ProjectSetupScreen view={allJoined} tabs={tabs} site={{ step: { kind: 'pin-proposed', lead: 'Kofi Mensah' }, lead: 'Kofi Mensah' }} onSlabAction={onSlabAction} />,
    );
    expect(screen.getByText('Kofi Mensah proposed the site pin')).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Check the site pin' }));
    await rerender(
      <ProjectSetupScreen
        view={allJoined}
        tabs={tabs}
        site={{ step: { kind: 'spot-proposed', spotId: 'front', spot: 'Front wall', lead: 'Kofi Mensah' }, lead: 'Kofi Mensah' }}
        onSlabAction={onSlabAction}
      />,
    );
    expect(screen.getByText('Kofi Mensah proposed a photo spot: Front wall')).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Check the spot' }));
    expect(onSlabAction).toHaveBeenCalledTimes(2);
  });
});

function withQueries(children: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

describe('the site-lead setting', () => {
  beforeEach(() => {
    mockRpc.mockReset();
    mockBack.mockReset();
  });

  it('names the chosen crew member with the lead the screen showed, then goes back', async () => {
    mockRpc.mockImplementation((name) => Promise.resolve(name === 'project_overview' ? { data: base, error: null } : { data: {}, error: null }));
    await render(withQueries(<SiteLeadRoute />));
    const user = userEvent.setup();
    await user.press(await screen.findByRole('radio', { name: /^Yaw Boateng/ }));
    await user.press(screen.getByRole('button', { name: 'Make Yaw Boateng the site lead' }));

    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
    expect(mockRpc).toHaveBeenCalledWith('set_site_lead', {
      p_id: 'project-1',
      p_expected_lead: null,
      p_command_id: 'c5000000-0000-4000-8000-000000000001',
      p_contract_id: 'contract-yaw',
    });
  });

  it("the slab's one fact is who leads the site now", async () => {
    mockRpc.mockImplementation((name) => Promise.resolve(name === 'project_overview' ? { data: base, error: null } : { data: {}, error: null }));
    const { unmount } = await render(withQueries(<SiteLeadRoute />));
    expect(await screen.findByText('No site lead yet')).toBeOnTheScreen();
    await unmount();

    const withLead = {
      ...base,
      project: { ...base.project, site_lead_contract_id: 'contract-kofi' },
      setup: { ...base.setup, has_site_lead: true },
      crew: [crew('contract-kofi', 'Kofi Mensah', true), crew('contract-yaw', 'Yaw Boateng')],
    };
    mockRpc.mockImplementation((name) => Promise.resolve(name === 'project_overview' ? { data: withLead, error: null } : { data: {}, error: null }));
    await render(withQueries(<SiteLeadRoute />));
    expect(await screen.findByText('Kofi Mensah is the site lead')).toBeOnTheScreen();
  });

  it('a lost race says so and reads the project again', async () => {
    mockRpc.mockImplementation((name) =>
      Promise.resolve(name === 'project_overview' ? { data: base, error: null } : { data: null, error: { code: 'state_changed', message: 'state_changed' } }),
    );
    await render(withQueries(<SiteLeadRoute />));
    const user = userEvent.setup();
    await user.press(await screen.findByRole('radio', { name: /^Kofi Mensah/ }));
    await user.press(screen.getByRole('button', { name: 'Make Kofi Mensah the site lead' }));

    expect(await screen.findByText('This changed since you opened it. Check it again.')).toBeOnTheScreen();
    await waitFor(() => expect(mockRpc.mock.calls.filter(([name]) => name === 'project_overview').length).toBeGreaterThanOrEqual(2));
    expect(mockBack).not.toHaveBeenCalled();
  });
});
