import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { formatGhanaDayYear, ghanaDate } from '@workflow-pro/shared';
import { fireEvent, render, screen, userEvent, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import NewProjectRoute from '@/app/(app)/projects/new';

type Answer = Promise<{ data: unknown; error: unknown }>;
const mockRpc = jest.fn<(name: string, args: Record<string, unknown>) => Answer>();
const mockReplace = jest.fn();
// Every id expo-crypto made, in order: each call makes a new one, as the real one does.
const mockIds: string[] = [];
let mockFullName: string | null = null;

jest.mock('@/lib/supabase', () => ({
  getSupabase: () => ({ rpc: (name: string, args: Record<string, unknown>) => mockRpc(name, args) }),
}));
jest.mock('@/features/account/queries', () => ({
  accountKey: (userId: string | null) => ['account', userId],
  useAccount: () => ({ data: { profile: { full_name: mockFullName } } }),
}));
jest.mock('@/lib/session', () => ({ useSession: () => ({ status: 'signed_in', session: { user: { id: 'client-1' } } }) }));
// The person's employer: none yet (a client's first project makes their own), or a team's.
let mockEmployer: { role: string; org: { id: string } } | null = null;
jest.mock('@/features/employer/queries', () => ({
  useMyEmployer: () => ({ isPending: false, isError: false, isSuccess: true, data: mockEmployer, refetch: () => {} }),
}));
jest.mock('@/lib/use-online', () => ({ useOnline: () => true }));
// Lagos keeps one hour ahead of Ghana all year.
jest.mock('@/lib/phone-zone', () => ({ phoneTimeZone: () => 'Africa/Lagos' }));
jest.mock('expo-crypto', () => ({
  randomUUID: () => {
    const id = `10000000-0000-4000-8000-${String(mockIds.length + 1).padStart(12, '0')}`;
    mockIds.push(id);
    return id;
  },
}));
const mockRedirect = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ back: () => {}, canGoBack: () => true, replace: (to: unknown) => mockReplace(to) }),
  Redirect: ({ href }: { href: unknown }) => {
    mockRedirect(href);
    return null;
  },
}));

// What postgrest-js 2.119 answers when a request never reaches the database: a plain object, not
// the TypeError fetch threw, with status 0.
const noSignal = { message: 'TypeError: Network request failed', details: 'TypeError: Network request failed', hint: '', code: '' };
const made = (args: Record<string, unknown>): Answer => Promise.resolve({ data: { id: args.p_id }, error: null });

function withQueries(children: ReactNode) {
  // An endless cache time schedules no clean-up timer, so nothing is left running after a test.
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

const save = () => userEvent.setup().press(screen.getByRole('button', { name: 'Save project' }));
const creates = () => mockRpc.mock.calls.filter(([name]) => name === 'create_project_v2').map(([, args]) => args);

describe('making a project', () => {
  beforeEach(() => {
    mockRpc.mockReset();
    mockReplace.mockReset();
    mockIds.length = 0;
    mockFullName = null;
    mockEmployer = null;
    mockRedirect.mockReset();
  });

  it('asks for what is missing and calls nothing until the form is right', async () => {
    await render(withQueries(<NewProjectRoute />));
    await save();
    expect(await screen.findByText('Give the project a name.')).toBeOnTheScreen();
    expect(screen.getByText('Add your name.')).toBeOnTheScreen();
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it("clears a field's problem once that field changes, and keeps the others' until the next save", async () => {
    await render(withQueries(<NewProjectRoute />));
    await save();
    expect(await screen.findByText('Give the project a name.')).toBeOnTheScreen();

    await fireEvent.changeText(screen.getByLabelText('Project name'), 'House at Kasoa');
    expect(screen.queryByText('Give the project a name.')).toBeNull();
    expect(screen.getByText('Add your name.')).toBeOnTheScreen();

    await userEvent.setup().press(screen.getByRole('checkbox', { name: 'Saturday' }));
    expect(screen.getByText('Add your name.')).toBeOnTheScreen();
  });

  it("makes the project with the form's own id, so a retry after no signal makes no second one", async () => {
    mockRpc.mockImplementationOnce(() => Promise.resolve({ data: null, error: noSignal })).mockImplementationOnce((_name, args) => made(args));
    await render(withQueries(<NewProjectRoute />));
    await fireEvent.changeText(screen.getByLabelText('Project name'), '  House at Kasoa ');
    await fireEvent.changeText(screen.getByLabelText('Your name'), 'Akosua Mensah');
    await save();
    expect(await screen.findByText("Needs signal. Try again when you're online.")).toBeOnTheScreen();

    await save();
    await waitFor(() => expect(mockReplace).toHaveBeenCalledTimes(1));
    const [first, retry] = creates();
    // The retry sends the first try's id, the one the form made when it opened.
    expect(creates()).toHaveLength(2);
    expect(retry.p_id).toBe(first.p_id);
    expect(first.p_id).toBe(mockIds[0]);
    expect(retry).toEqual(first);
    expect(mockReplace).toHaveBeenCalledWith({ pathname: '/projects/[id]', params: { id: mockIds[0] } });
    expect(first).toEqual(
      expect.objectContaining({
        p_name: 'House at Kasoa',
        p_working_days: 31,
        p_working_hours_start: '07:00',
        p_working_hours_end: '16:00',
        p_your_name: 'Akosua Mensah',
      }),
    );
  });

  it.each([
    ['employer_required', 'Switch to employer on your account to do this.'],
    ['project_limit_reached', 'You can make up to 20 projects a day. Try again tomorrow.'],
  ])('shows a refusal (%s) in words', async (code, line) => {
    mockFullName = 'Akosua Mensah';
    mockRpc.mockResolvedValue({ data: null, error: { code, message: code } });
    await render(withQueries(<NewProjectRoute />));
    expect(screen.queryByLabelText('Your name')).toBeNull();
    await fireEvent.changeText(screen.getByLabelText('Project name'), 'House at Kasoa');
    await save();
    expect(await screen.findByText(line)).toBeOnTheScreen();
    expect(creates()[0]).not.toHaveProperty('p_your_name', expect.any(String));
  });

  it("finds the area after a pause in typing, names it with its district, and saves the one chosen", async () => {
    mockFullName = 'Akosua Mensah';
    mockRpc.mockImplementation((name, args) =>
      name === 'search_places'
        ? Promise.resolve({ data: [{ id: 'kasoa', name: 'Kasoa', region: 'Central', district: 'Awutu Senya East Municipal' }], error: null })
        : made(args),
    );
    await render(withQueries(<NewProjectRoute />));
    await fireEvent.changeText(screen.getByLabelText('Project name'), 'House at Kasoa');
    await fireEvent.changeText(screen.getByLabelText('Town or area'), 'Kaso');
    await userEvent.setup().press(await screen.findByRole('button', { name: 'Kasoa, Awutu Senya East Municipal, Central' }));
    expect(mockRpc).toHaveBeenCalledWith('search_places', { p_query: 'Kaso' });
    expect(screen.getByText('Kasoa, Awutu Senya East Municipal, Central')).toBeOnTheScreen();
    await save();
    await waitFor(() => expect(mockRpc).toHaveBeenCalledWith('create_project_v2', expect.objectContaining({ p_place_id: 'kasoa' })));
  });

  it('takes an end date, if the client knows one, chosen from today on', async () => {
    mockFullName = 'Akosua Mensah';
    mockRpc.mockImplementation((_name, args) => made(args));
    const today = ghanaDate(new Date());
    await render(withQueries(<NewProjectRoute />));
    await fireEvent.changeText(screen.getByLabelText('Project name'), 'House at Kasoa');
    const user = userEvent.setup();
    await user.press(screen.getByRole('link', { name: 'Add an end date' }));
    await user.press(screen.getByTestId(`project-end-date-chooser-${today}`));
    expect(screen.getByTestId('project-end-date')).toHaveTextContent(`Ends ${formatGhanaDayYear(new Date(`${today}T12:00:00Z`))}`);
    await save();
    await waitFor(() => expect(creates()).toHaveLength(1));
    expect(creates()[0]).toEqual(expect.objectContaining({ p_name: 'House at Kasoa', p_end_date: today }));
  });

  it("says the hours are Ghana time, with the phone's own clock beside them", async () => {
    await render(withQueries(<NewProjectRoute />));
    expect(screen.getByText("Hours are Ghana time. That's 08:00 to 17:00 in Lagos today.")).toBeOnTheScreen();
  });
});

// Regression: a team member's project went to a new organisation of their own, not the team's,
// because the app never named one (combined slice 1). Found by /review of PR #13 on 2026-12-03.
describe("a team member's project", () => {
  beforeEach(() => {
    mockRpc.mockReset();
    mockReplace.mockReset();
    mockIds.length = 0;
    mockFullName = 'Ama Owusu';
    mockRedirect.mockReset();
  });

  it("goes to the team's company when a hiring manager makes it", async () => {
    mockEmployer = { role: 'hiring_manager', org: { id: 'org-1' } };
    mockRpc.mockImplementation((_name, args) => made(args));
    await render(withQueries(<NewProjectRoute />));
    await fireEvent.changeText(screen.getByLabelText('Project name'), 'Shops at Kasoa');
    await save();
    await waitFor(() => expect(creates()).toHaveLength(1));
    expect(creates()[0]).toEqual(expect.objectContaining({ p_name: 'Shops at Kasoa', p_org_id: 'org-1' }));
  });

  it("names no organisation for a client's first project, which makes their own", async () => {
    mockEmployer = null;
    mockRpc.mockImplementation((_name, args) => made(args));
    await render(withQueries(<NewProjectRoute />));
    await fireEvent.changeText(screen.getByLabelText('Project name'), 'House at Kasoa');
    await save();
    await waitFor(() => expect(creates()).toHaveLength(1));
    expect(creates()[0]?.p_org_id).toBeUndefined();
  });

  it('sends a site supervisor back to the projects, since they make none', async () => {
    mockEmployer = { role: 'site_supervisor', org: { id: 'org-1' } };
    await render(withQueries(<NewProjectRoute />));
    expect(mockRedirect).toHaveBeenCalledWith('/projects');
    expect(mockRpc).not.toHaveBeenCalled();
  });
});
