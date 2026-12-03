import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, userEvent, waitFor, within } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import TeamRoute from '@/app/(app)/employer/team';

type Answer = Promise<{ data: unknown; error: unknown }>;
const mockRpc = jest.fn<(name: string, args: Record<string, unknown>) => Answer>();
const mockReplace = jest.fn();
let mockRole = 'owner';
let mockMembers: Record<string, unknown>[] = [];
let mockInvites: Record<string, unknown>[] = [];
const mockIds: string[] = [];

const org = {
  id: 'org-1',
  type: 'company',
  name: 'Mensah Builders Ltd',
  verification_status: 'approved',
  logo_path: null,
  industry: null,
  size: null,
  address_text: null,
  place: null,
  website: null,
  description: null,
  project_types: [],
  registration_number: null,
  tin: null,
};

jest.mock('expo-crypto', () => ({
  randomUUID: () => {
    const id = `invite-${mockIds.length + 1}`;
    mockIds.push(id);
    return id;
  },
}));
jest.mock('@/lib/supabase', () => ({
  getSupabase: () => ({
    from: (table: string) => ({
      select: () => {
        if (table === 'org_members') return { eq: () => ({ eq: () => ({ order: () => Promise.resolve({ data: [{ org_id: 'org-1', role: mockRole }], error: null }) }) }) };
        if (table === 'organizations') return { eq: () => ({ single: () => Promise.resolve({ data: org, error: null }) }) };
        if (table === 'org_invites') return { eq: () => ({ eq: () => ({ order: () => Promise.resolve({ data: mockInvites, error: null }) }) }) };
        return { eq: () => ({ maybeSingle: () => Promise.resolve({ data: { name: org.name, verified: true, place: null }, error: null }) }) };
      },
    }),
    storage: { from: () => ({ getPublicUrl: () => ({ data: { publicUrl: '' } }) }) },
    rpc: (name: string, args: Record<string, unknown>) => (name === 'org_team' ? Promise.resolve({ data: mockMembers, error: null }) : mockRpc(name, args)),
  }),
}));
jest.mock('@/lib/session', () => ({ useSession: () => ({ status: 'signed_in', session: { user: { id: 'adwoa' } } }) }));
jest.mock('@/lib/use-online', () => ({ useOnline: () => true }));
jest.mock('expo-router', () => ({
  useRouter: () => ({ replace: (to: unknown) => mockReplace(to), back: () => {}, canGoBack: () => true }),
  Redirect: () => null,
}));

function withQueries(children: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  mockRpc.mockReset();
  mockRpc.mockResolvedValue({ data: null, error: null });
  mockReplace.mockReset();
  mockIds.length = 0;
  mockRole = 'owner';
  mockMembers = [
    { profile_id: 'adwoa', full_name: 'Adwoa Mensah', role: 'owner', joined_at: '2026-12-01T09:00:00Z' },
    { profile_id: 'kojo', full_name: 'Kojo Asante', role: 'admin', joined_at: '2026-12-02T09:00:00Z' },
    { profile_id: 'yaw', full_name: 'Yaw Boateng', role: 'site_supervisor', joined_at: '2026-12-02T10:00:00Z' },
  ];
  mockInvites = [{ id: 'inv-1', phone_e164: '+233201234567', email: null, role: 'hiring_manager', sent_at: '2026-12-01T09:00:00Z', expires_at: '2026-12-08T09:00:00Z' }];
});

describe('the team', () => {
  it('lists the team owner first, with the roles, and the invites waiting', async () => {
    await render(withQueries(<TeamRoute />));
    expect(await screen.findByText('Adwoa Mensah (you)')).toBeOnTheScreen();
    expect(within(screen.getByTestId('team-member-kojo')).getByText('Admin')).toBeOnTheScreen();
    expect(screen.getByText('020 123 4567')).toBeOnTheScreen();
    expect(screen.getByText('Hiring manager · sent Tue 1 Dec · runs out Tue 8 Dec')).toBeOnTheScreen();
  });

  it("invites someone by phone, with the form's own id, and empties the form", async () => {
    await render(withQueries(<TeamRoute />));
    await fireEvent.changeText(await screen.findByLabelText('Their phone number'), '055 012 3456');
    const user = userEvent.setup();
    await user.press(screen.getByTestId('team-invite-role-hiring_manager'));
    await user.press(screen.getByRole('button', { name: 'Send the invite' }));
    await waitFor(() =>
      expect(mockRpc).toHaveBeenCalledWith('invite_member', { p_id: 'invite-1', p_org_id: 'org-1', p_role: 'hiring_manager', p_phone_e164: '+233550123456', p_email: undefined }),
    );
    await waitFor(() => expect(screen.getByLabelText('Their phone number').props.value).toBe(''));
  });

  it('asks for the role before sending, and shows a refusal in words', async () => {
    mockRpc.mockResolvedValue({ data: null, error: { code: 'invite_pending', message: 'invite_pending' } });
    await render(withQueries(<TeamRoute />));
    await fireEvent.changeText(await screen.findByLabelText('Their phone number'), '020 123 4567');
    const user = userEvent.setup();
    await user.press(screen.getByRole('button', { name: 'Send the invite' }));
    expect(await screen.findByText('Choose their role.')).toBeOnTheScreen();
    expect(mockRpc).not.toHaveBeenCalled();
    await user.press(screen.getByTestId('team-invite-role-site_supervisor'));
    await user.press(screen.getByRole('button', { name: 'Send the invite' }));
    expect(await screen.findByText('That number or address already has an invite waiting.')).toBeOnTheScreen();
  });

  it('sends an invite again and withdraws one', async () => {
    await render(withQueries(<TeamRoute />));
    const user = userEvent.setup();
    await user.press(await screen.findByRole('link', { name: 'Send it again' }));
    await waitFor(() => expect(mockRpc).toHaveBeenCalledWith('resend_invite', { p_id: 'inv-1' }));
    await user.press(screen.getByRole('link', { name: 'Withdraw the invite' }));
    await waitFor(() => expect(mockRpc).toHaveBeenCalledWith('withdraw_invite', { p_id: 'inv-1' }));
  });

  it("changes a member's role, and removes one only once it's confirmed", async () => {
    await render(withQueries(<TeamRoute />));
    const user = userEvent.setup();
    await user.press(await screen.findByTestId('team-change-yaw'));
    await user.press(screen.getByTestId('team-role-yaw-hiring_manager'));
    await waitFor(() => expect(mockRpc).toHaveBeenCalledWith('set_member_role', { p_org_id: 'org-1', p_profile_id: 'yaw', p_role: 'hiring_manager' }));

    await user.press(screen.getByTestId('team-remove-kojo'));
    expect(screen.getByText("Remove Kojo Asante? They stop seeing the team's projects.")).toBeOnTheScreen();
    expect(mockRpc).not.toHaveBeenCalledWith('remove_member', expect.anything());
    await user.press(screen.getByTestId('team-remove-confirm-kojo'));
    await waitFor(() => expect(mockRpc).toHaveBeenCalledWith('remove_member', { p_org_id: 'org-1', p_profile_id: 'kojo' }));
  });

  it("lets a hiring manager read the team and leave it, but not change it", async () => {
    mockRole = 'hiring_manager';
    mockMembers = [...mockMembers, { profile_id: 'adwoa-hm', full_name: 'Ama Owusu', role: 'hiring_manager', joined_at: '2026-12-02T11:00:00Z' }].map((member) =>
      member.profile_id === 'adwoa' ? { ...member, role: 'hiring_manager' } : member.profile_id === 'adwoa-hm' ? { ...member, role: 'owner', profile_id: 'owner-1', full_name: 'Esi Owner' } : member,
    );
    // Regression: ISSUE-001 — someone who left a team kept its projects in their list
    // Found by /qa on 2026-12-03
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } } });
    client.setQueryData(['projects', 'adwoa'], [{ id: 'p1', name: 'Shops at Kasoa', area: null }]);
    await render(
      <QueryClientProvider client={client}>
        <TeamRoute />
      </QueryClientProvider>,
    );
    expect(await screen.findByText('Adwoa Mensah (you)')).toBeOnTheScreen();
    expect(screen.queryByText('Invite someone')).toBeNull();
    expect(screen.queryByText('Invites waiting')).toBeNull();
    expect(screen.queryByTestId('team-change-yaw')).toBeNull();
    const user = userEvent.setup();
    await user.press(screen.getByTestId('team-leave'));
    await user.press(screen.getByTestId('team-remove-confirm-adwoa'));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/account'));
    expect(mockRpc).toHaveBeenCalledWith('remove_member', { p_org_id: 'org-1', p_profile_id: 'adwoa' });
    expect(client.getQueryState(['projects', 'adwoa'])?.isInvalidated).toBe(true);
  });
});
