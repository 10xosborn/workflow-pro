import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, userEvent, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import InvitesRoute from '@/app/(app)/invites';

import { useInvitePrompt } from '../invite-prompt';

type Answer = Promise<{ data: unknown; error: unknown }>;
const mockRpc = jest.fn<(name: string, args?: Record<string, unknown>) => Answer>();
const mockReplace = jest.fn();
const mockPush = jest.fn();
let mockInvites: Record<string, unknown>[] = [];

jest.mock('@/lib/supabase', () => ({
  getSupabase: () => ({
    storage: { from: () => ({ getPublicUrl: (path: string) => ({ data: { publicUrl: `https://logos.example/${path}` } }) }) },
    rpc: (name: string, args?: Record<string, unknown>) => (name === 'my_org_invites' ? Promise.resolve({ data: mockInvites, error: null }) : mockRpc(name, args)),
  }),
}));
jest.mock('@/lib/session', () => ({ useSession: () => ({ status: 'signed_in', session: { user: { id: 'kojo' } } }) }));
jest.mock('@/lib/use-online', () => ({ useOnline: () => true }));
jest.mock('expo-router', () => ({
  useRouter: () => ({ replace: (to: unknown) => mockReplace(to), push: (to: unknown) => mockPush(to), back: () => {}, canGoBack: () => true }),
}));

function withQueries(children: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

const invite = {
  id: 'inv-1',
  org_id: 'org-1',
  org_type: 'company',
  org_name: 'Mensah Builders Ltd',
  logo_path: 'org-1/logo.png',
  verified: true,
  role: 'hiring_manager',
  invited_by_name: 'Adwoa Mensah',
  expires_at: '2026-12-10T09:00:00Z',
};

beforeEach(() => {
  mockRpc.mockReset();
  mockRpc.mockResolvedValue({ data: null, error: null });
  mockReplace.mockReset();
  mockPush.mockReset();
  mockInvites = [invite];
});

describe('an invite to a team', () => {
  it("shows the company's card, who invited, the role and when it runs out", async () => {
    await render(withQueries(<InvitesRoute />));
    expect(await screen.findByText('Mensah Builders Ltd')).toBeOnTheScreen();
    expect(screen.getByText('Verified')).toBeOnTheScreen();
    expect(screen.getByText('Adwoa Mensah invited you to join as a hiring manager.')).toBeOnTheScreen();
    expect(screen.getByText('Makes projects and hires workers.')).toBeOnTheScreen();
    expect(screen.getByText('The invite runs out Thu 10 Dec.')).toBeOnTheScreen();
  });

  it('joins the team, then opens Account', async () => {
    await render(withQueries(<InvitesRoute />));
    await userEvent.setup().press(await screen.findByRole('button', { name: 'Join the team' }));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/account'));
    expect(mockRpc).toHaveBeenCalledWith('accept_org_invite', { p_id: 'inv-1' });
  });

  // Regression: ISSUE-001 — joining a team left the Projects tab on the list from before (none)
  // Found by /qa on 2026-12-03
  // Report: .gstack/qa-reports/run-20261203T212524Z/qa-report-localhost-2026-12-03.md
  it("reads the Projects list again once the person joins, so the team's projects show", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } } });
    client.setQueryData(['projects', 'kojo'], []);
    await render(
      <QueryClientProvider client={client}>
        <InvitesRoute />
      </QueryClientProvider>,
    );
    await userEvent.setup().press(await screen.findByRole('button', { name: 'Join the team' }));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/account'));
    expect(client.getQueryState(['projects', 'kojo'])?.isInvalidated).toBe(true);
  });

  it('declines it', async () => {
    await render(withQueries(<InvitesRoute />));
    await userEvent.setup().press(await screen.findByRole('link', { name: 'Decline' }));
    await waitFor(() => expect(mockRpc).toHaveBeenCalledWith('decline_org_invite', { p_id: 'inv-1' }));
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('says so when an invite has ended meanwhile', async () => {
    mockRpc.mockResolvedValue({ data: null, error: { code: 'invite_ended', message: 'invite_ended' } });
    await render(withQueries(<InvitesRoute />));
    await userEvent.setup().press(await screen.findByRole('button', { name: 'Join the team' }));
    expect(await screen.findByText('This invite has already been answered, withdrawn or has run out.')).toBeOnTheScreen();
  });

  it('says none are waiting', async () => {
    mockInvites = [];
    await render(withQueries(<InvitesRoute />));
    expect(await screen.findByText('No invites are waiting.')).toBeOnTheScreen();
  });
});

describe('the invite prompt', () => {
  function Prompt() {
    useInvitePrompt('kojo');
    return null;
  }

  it('opens the invites once for the person, not again in the same session', async () => {
    const first = await render(withQueries(<Prompt />));
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/invites'));
    await first.unmount();
    await render(withQueries(<Prompt />));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(mockPush).toHaveBeenCalledTimes(1);
  });
});
