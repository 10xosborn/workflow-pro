import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, userEvent, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import ProfileBuildRoute from '@/app/(app)/profile/build/[step]';
import ProfileTabRoute from '@/app/(app)/profile/index';
import { busyUntilRange } from '@/features/profile/worker-profile';

// The build route's wiring (slice 1.2, step 4): each step saves through the database calls the
// screens can't see, then moves on; the email code, a custom skill and a refused publish follow
// the database's answers. The Supabase client is faked in memory, call by call.

type Row = Record<string, unknown>;
type Call = { table: string; op: 'select' | 'insert' | 'update' | 'delete'; payload?: unknown; filters: [string, unknown][] };
type Answer = { data: unknown; error: unknown };

const mockReplace = jest.fn();
const mockDismissTo = jest.fn();
const mockRedirect = jest.fn();
let mockUploadsOpen = false;
let mockParams: { step?: string; mode?: string } = {};
const mockRecorded: (Call | { rpc: string; args?: Row } | { auth: string; args: Row })[] = [];
const failures = new Set<string>();
let mockPublishAnswer: Answer = { data: {}, error: null };

const kasoa = { id: 'place-kasoa', name: 'Kasoa', region: 'Central', district: null };
let db: {
  profile: Row;
  worker: Row | null;
  trades: Row[];
  skills: Row[];
  card: Row | null;
};

const workerRow = (patch: Row = {}): Row => ({
  profile_id: 'worker-1',
  years_experience: 8,
  job_types: ['contract'],
  working_days: 63,
  expected_daily_pesewas: 15000,
  expected_monthly_pesewas: null,
  travel_radius_km: 20,
  available_from: null,
  availability: 'available_now',
  busy_until: null,
  notes: null,
  published_at: null,
  completeness_pct: 76,
  missing: ['portrait', 'available_from', 'work_history'],
  ...patch,
});

// What one finished query answers, from the in-memory rows; writes change them as the database would.
function answer(call: Call, single: boolean): Promise<Answer> {
  mockRecorded.push(call);
  const key = `${call.table}.${call.op}`;
  if (failures.has(key)) {
    failures.delete(key);
    return Promise.resolve({ data: null, error: { message: 'TypeError: Network request failed', details: '', hint: '', code: '' } });
  }
  if (call.op === 'select') {
    const rows: Record<string, unknown> = {
      profiles: db.profile,
      worker_profiles: db.worker,
      worker_trades: db.trades,
      worker_skills: db.skills,
      work_history: [],
      worker_cards: db.card,
      trades: [
        { id: 'trade-mason', slug: 'mason', name_key: 'trade.mason', glyph_key: 'mason' },
        { id: 'trade-tiler', slug: 'tiler', name_key: 'trade.tiler', glyph_key: 'tiler' },
      ],
      skills: [{ id: 'skill-mason-blockLaying', trade_id: 'trade-mason', name_key: 'skill.mason.blockLaying', custom_name: null, moderation_status: 'approved' }],
    };
    return Promise.resolve({ data: rows[call.table] ?? null, error: null });
  }
  if (call.table === 'worker_profiles' && call.op === 'insert') {
    if (db.worker) return Promise.resolve({ data: null, error: { code: '23505', message: 'duplicate key' } });
    db.worker = workerRow({ working_days: 0, expected_daily_pesewas: null, travel_radius_km: null, missing: ['portrait'] });
  }
  if (call.table === 'worker_trades' && call.op === 'insert') db.trades.push(...(call.payload as Row[]).map((row) => ({ trade_id: row.trade_id, is_primary: row.is_primary })));
  if (call.table === 'profiles' && call.op === 'update') db.profile = { ...db.profile, ...(call.payload as Row) };
  return Promise.resolve({ data: single ? {} : [], error: null });
}

function mockFrom(table: string) {
  const call: Call = { table, op: 'select', filters: [] };
  const builder = {
    select: () => builder,
    insert: (payload: unknown) => Object.assign(call, { op: 'insert', payload }) && builder,
    update: (payload: unknown) => Object.assign(call, { op: 'update', payload }) && builder,
    delete: () => Object.assign(call, { op: 'delete' }) && builder,
    eq: (column: string, value: unknown) => call.filters.push([column, value]) && builder,
    in: (column: string, value: unknown) => call.filters.push([column, value]) && builder,
    order: () => builder,
    single: () => answer(call, true),
    maybeSingle: () => answer(call, true),
    then: (resolve: (value: Answer) => unknown, reject: (reason: unknown) => unknown) => answer(call, false).then(resolve, reject),
  };
  return builder;
}

jest.mock('@/lib/supabase', () => ({
  getSupabase: () => ({
    from: mockFrom,
    rpc: (name: string, args?: Record<string, unknown>) => {
      // A read, not a write: whether ID uploads are open (slice 1.3), closed here as on a hosted project.
      if (name === 'public_settings') return Promise.resolve({ data: [{ key: 'id_uploads_open', value: mockUploadsOpen }], error: null });
      mockRecorded.push({ rpc: name, args });
      if (name === 'publish_worker_profile') return Promise.resolve(mockPublishAnswer);
      if (name === 'add_custom_skill') return Promise.resolve({ data: { id: 'skill-kofi-kerb' }, error: null });
      if (name === 'unpublish_worker_profile' || name === 'set_availability') return Promise.resolve({ data: null, error: null });
      return Promise.resolve({ data: null, error: { message: `unexpected call: ${name}` } });
    },
    storage: { from: () => ({ upload: () => Promise.resolve({ error: null }), createSignedUrl: () => Promise.resolve({ data: { signedUrl: 'https://example.com/p.jpg' }, error: null }) }) },
    auth: {
      updateUser: (args: Row) => {
        mockRecorded.push({ auth: 'updateUser', args });
        return Promise.resolve({ data: {}, error: null });
      },
      verifyOtp: (args: Row) => {
        mockRecorded.push({ auth: 'verifyOtp', args });
        return Promise.resolve({ data: {}, error: null });
      },
    },
  }),
}));
jest.mock('@/lib/session', () => ({ useSession: () => ({ status: 'signed_in', session: { user: { id: 'worker-1' } } }) }));
jest.mock('@/lib/use-online', () => ({ useOnline: () => true }));
jest.mock('expo-crypto', () => ({ randomUUID: () => 'c0000000-0000-4000-8000-000000000001' }));
jest.mock('@/features/profile/portrait-file', () => ({ pickPortrait: jest.fn(), portraitBytes: jest.fn() }));
jest.mock('expo-router', () => ({
  useRouter: () => ({ replace: (to: unknown) => mockReplace(to), dismissTo: (to: unknown) => mockDismissTo(to), push: () => {}, back: () => {}, canGoBack: () => true }),
  useLocalSearchParams: () => mockParams,
  Redirect: ({ href }: { href: unknown }) => {
    mockRedirect(href);
    return null;
  },
}));

// The Profile tab's route, with the same in-memory database.
function showTab() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } } });
  return render(
    <QueryClientProvider client={client}>
      <ProfileTabRoute />
    </QueryClientProvider>,
  );
}

function show(step: string, mode: 'build' | 'edit' = 'build') {
  mockParams = { step, mode };
  // An endless cache time schedules no clean-up timer, so nothing is left running after a test.
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } } });
  const wrap = (children: ReactNode) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  return render(wrap(<ProfileBuildRoute />));
}

const writes = () => mockRecorded.filter((entry) => !('table' in entry) || entry.op !== 'select');
const selects = (table: string) => mockRecorded.filter((entry) => 'table' in entry && entry.table === table && entry.op === 'select').length;
const toStep = (step: string) => ({ pathname: '/profile/build/[step]', params: { step, mode: 'build' } });

beforeEach(() => {
  mockReplace.mockReset();
  mockDismissTo.mockReset();
  mockRedirect.mockReset();
  mockUploadsOpen = false;
  mockRecorded.length = 0;
  failures.clear();
  mockPublishAnswer = { data: {}, error: null };
  db = {
    profile: { full_name: 'Kofi Mensah', phone_e164: '+233241234567', email: null, portrait_path: null, languages: [], area: kasoa },
    worker: null,
    trades: [],
    skills: [],
    card: null,
  };
});

describe('building the profile', () => {
  it('starts the profile row, saves About you, and goes on to the trade', async () => {
    await show('about');
    // The step's own fields, not the disabled slab the frame shows while the profile loads.
    expect(await screen.findByLabelText('Your name')).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Save and go on' }));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith(toStep('trade')));
    expect(writes()).toEqual([
      { table: 'worker_profiles', op: 'insert', payload: { profile_id: 'worker-1' }, filters: [] },
      { table: 'profiles', op: 'update', payload: { full_name: 'Kofi Mensah', area_place_id: 'place-kasoa' }, filters: [['id', 'worker-1']] },
    ]);
  });

  // Regression: QA-001, saving About you from the Profile tab sent the profile-row insert again (409)
  // Found by /qa on 2026-11-29
  // Report: .gstack/qa-reports/run-20261129T201301Z/qa-report-127.0.0.1-2026-11-29.md
  it('edits About you on a started profile without starting the row again', async () => {
    db.worker = workerRow();
    await show('about', 'edit');
    expect(await screen.findByLabelText('Your name')).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(mockDismissTo).toHaveBeenCalledWith('/profile'));
    expect(writes()).toEqual([
      { table: 'profiles', op: 'update', payload: { full_name: 'Kofi Mensah', area_place_id: 'place-kasoa' }, filters: [['id', 'worker-1']] },
    ]);
  });

  it('asks Auth to change the email, then takes the code it sends before going on', async () => {
    await show('about');
    await fireEvent.changeText(await screen.findByLabelText('Email (optional)'), 'Kofi@Example.com');
    const user = userEvent.setup();
    await user.press(screen.getByRole('button', { name: 'Save and go on' }));
    expect(await screen.findByText('We sent a code to kofi@example.com. Enter it to confirm your email.')).toBeOnTheScreen();
    expect(mockReplace).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByLabelText('Code from the email'), '482913');
    await user.press(screen.getByRole('button', { name: 'Confirm your email' }));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith(toStep('trade')));
    expect(mockRecorded).toContainEqual({ auth: 'updateUser', args: { email: 'kofi@example.com' } });
    expect(mockRecorded).toContainEqual({ auth: 'verifyOtp', args: { email: 'kofi@example.com', token: '482913', type: 'email_change' } });
  });

  it('saves the trades before a skill of the worker’s own joins one', async () => {
    db.worker = workerRow();
    db.trades = [{ trade_id: 'trade-mason', is_primary: true }];
    await show('trade');
    const user = userEvent.setup();
    await user.press(await screen.findByRole('link', { name: 'Add a skill of your own' }));
    await fireEvent.changeText(screen.getByLabelText('Your own skill'), 'Kerb laying');
    await user.press(screen.getByRole('button', { name: 'Add the skill' }));
    await waitFor(() => expect(mockRecorded).toContainEqual({ rpc: 'add_custom_skill', args: { p_trade_id: 'trade-mason', p_name: 'Kerb laying' } }));
    const order = writes().map((entry) => ('rpc' in entry ? entry.rpc : 'table' in entry ? `${entry.table}.${entry.op}` : entry.auth));
    expect(order.indexOf('worker_profiles.update')).toBeLessThan(order.indexOf('add_custom_skill'));
  });

  // Regression: FINDING-002, "Save and go on" dropped a job or skill typed into its open form
  // Found by /design-review on 2026-12-01
  it('adds a job and a skill typed into their open forms when Save and go on is pressed', async () => {
    db.worker = workerRow();
    db.trades = [{ trade_id: 'trade-mason', is_primary: true }];
    await show('trade');
    const user = userEvent.setup();
    await user.press(await screen.findByRole('link', { name: 'Add a skill of your own' }));
    await fireEvent.changeText(screen.getByLabelText('Your own skill'), 'Kerb laying');
    await user.press(screen.getByRole('link', { name: 'Add a job' }));
    await fireEvent.changeText(screen.getByLabelText('Role, such as Mason'), 'Mason');
    await fireEvent.changeText(screen.getByLabelText('Company or project'), 'Kasoa market stalls');
    await fireEvent.changeText(screen.getByLabelText('Years'), '3');
    await user.press(screen.getByRole('button', { name: 'Save and go on' }));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith(toStep('availability')));
    expect(mockRecorded).toContainEqual({ rpc: 'add_custom_skill', args: { p_trade_id: 'trade-mason', p_name: 'Kerb laying' } });
    expect(mockRecorded).toContainEqual({
      table: 'work_history',
      op: 'insert',
      payload: { worker_id: 'worker-1', role: 'Mason', company_or_project: 'Kasoa market stalls', years: 3, town: null },
      filters: [],
    });
  });

  it('goes on from the trade to Verify who you are, step 3 of 5, while ID uploads are open', async () => {
    mockUploadsOpen = true;
    db.worker = workerRow();
    db.trades = [{ trade_id: 'trade-mason', is_primary: true }];
    await show('trade');
    expect(await screen.findByText('Step 2 of 5')).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Save and go on' }));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith(toStep('verify')));
  });

  // Regression: ISSUE-004 — the verify step stacked two intros before its first button
  // Found by /qa on 2026-12-02
  // Report: .gstack/qa-reports/run-20261202T173720Z/qa-report-localhost-2026-12-02.md
  it('shows the verify step with one intro, while ID uploads are open', async () => {
    mockUploadsOpen = true;
    db.worker = workerRow();
    await show('verify');
    expect(await screen.findByText('Step 3 of 5')).toBeOnTheScreen();
    expect(screen.getByText(/employers see your badges, never your documents. You can also do this later from your profile./)).toBeOnTheScreen();
    expect(screen.queryByText("Kraphtsmen's team checks each one. Employers see your badges, never your documents.")).toBeNull();
  });

  it('sends a link to the verify step on to Availability while ID uploads are closed', async () => {
    db.worker = workerRow();
    await show('verify');
    await waitFor(() => expect(mockRedirect).toHaveBeenCalledWith(toStep('availability')));
  });

  it('stays on the step, naming the problem, when the typed job is incomplete', async () => {
    db.worker = workerRow();
    db.trades = [{ trade_id: 'trade-mason', is_primary: true }];
    await show('trade');
    const user = userEvent.setup();
    await user.press(await screen.findByRole('link', { name: 'Add a job' }));
    await fireEvent.changeText(screen.getByLabelText('Role, such as Mason'), 'Mason');
    await user.press(screen.getByRole('button', { name: 'Save and go on' }));
    expect(await screen.findByText('Add the company or project.')).toBeOnTheScreen();
    expect(mockReplace).not.toHaveBeenCalled();
    expect(writes()).toEqual([]);
  });

  it('reads the profile again after a save fails part-way, so a retry starts from what was saved', async () => {
    db.worker = workerRow();
    await show('trade');
    failures.add('worker_trades.insert');
    const user = userEvent.setup();
    await user.press((await screen.findAllByRole('checkbox', { name: 'Mason' }))[0]);
    const readsBefore = selects('worker_trades');
    await user.press(screen.getByRole('button', { name: 'Save and go on' }));
    expect(await screen.findByText("Needs signal. Try again when you're online.")).toBeOnTheScreen();
    await waitFor(() => expect(selects('worker_trades')).toBeGreaterThan(readsBefore));
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('names the fields a refused publish sends back', async () => {
    db.worker = workerRow({ missing: [] });
    db.trades = [{ trade_id: 'trade-mason', is_primary: true }];
    db.card = {
      full_name: 'Kofi Mensah',
      portrait_path: null,
      area_label: 'Kasoa, Central',
      trades: [{ trade_id: 'trade-mason', name_key: 'trade.mason', primary: true }],
      skills: [],
      years_experience: 8,
      languages: [],
      completed_contracts: 0,
      published: false,
    };
    mockPublishAnswer = {
      data: null,
      error: { code: 'profile_incomplete', message: 'profile_incomplete', details: JSON.stringify({ params: { missing: ['daily_rate'] }, request_id: null }), hint: '' },
    };
    await show('review');
    await userEvent.setup().press(await screen.findByRole('button', { name: 'Publish your profile' }));
    expect(await screen.findByRole('button', { name: 'Add your daily rate' })).toBeOnTheScreen();
    // The row names it; there's no second, red line saying the same (FINDING-005).
    expect(screen.queryByText('Some details are still missing. Add them, then publish.')).toBeNull();
    expect(mockDismissTo).not.toHaveBeenCalled();
  });
});

// The tab's route container wires publishing, hiding and availability to their commands; until
// /ship's coverage audit (1 Dec 2026) only the screen and the build steps had tests.
describe('the Profile tab', () => {
  const card = (patch: Row = {}): Row => ({
    full_name: 'Kofi Mensah',
    portrait_path: null,
    area_label: 'Kasoa, Central',
    trades: [{ trade_id: 'trade-mason', name_key: 'trade.mason', primary: true }],
    skills: [],
    years_experience: 8,
    languages: [],
    completed_contracts: 0,
    published: false,
    ...patch,
  });
  const ready = (patch: Row = {}) => {
    db.worker = workerRow({ missing: ['portrait'], ...patch });
    db.trades = [{ trade_id: 'trade-mason', is_primary: true }];
  };

  // Value: protects=the tab's Publish button calls publish_worker_profile; fails_when=the container stops wiring onPublish to the command; why_new=no test rendered the tab's route; seam=none; no_claim=the database's publish rules (pgTAP covers them)
  it('publishes from the tab', async () => {
    ready();
    db.card = card();
    await showTab();
    await userEvent.setup().press(await screen.findByRole('button', { name: 'Publish your profile' }));
    await waitFor(() => expect(mockRecorded).toContainEqual({ rpc: 'publish_worker_profile', args: undefined }));
  });

  // Value: protects=Hide my profile calls unpublish_worker_profile; fails_when=the container stops wiring onUnpublish; why_new=no test rendered the tab's route; seam=none; no_claim=the card leaving employers' lists (pgTAP covers the card rules)
  it('hides a card employers can see', async () => {
    ready({ published_at: '2026-11-30T10:00:00Z' });
    db.card = card({ published: true });
    await showTab();
    await userEvent.setup().press(await screen.findByRole('button', { name: 'Hide my profile' }));
    await waitFor(() => expect(mockRecorded).toContainEqual({ rpc: 'unpublish_worker_profile', args: undefined }));
  });

  // Value: protects=a chosen busy-until day reaches set_availability as that day; fails_when=the container drops the draft day or sends another kind; why_new=no test rendered the tab's route; seam=none; no_claim=the date range rule on the server (pgTAP covers busy_until_invalid)
  it('sets busy until the chosen day', async () => {
    ready();
    db.card = card();
    await showTab();
    const user = userEvent.setup();
    await user.press(await screen.findByRole("button", { name: "I'm busy until…" }));
    const day = busyUntilRange(new Date()).first;
    await user.press(screen.getByTestId(`profile-busy-day-${day}`));
    await user.press(screen.getByTestId('profile-busy-save'));
    await waitFor(() => expect(mockRecorded).toContainEqual({ rpc: 'set_availability', args: { p_availability: 'busy_until', p_busy_until: day } }));
  });
});
