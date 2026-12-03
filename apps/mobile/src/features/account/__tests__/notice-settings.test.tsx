import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, userEvent, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import NoticeSettingsRoute from '@/app/(app)/settings/notices';

import { isOn, noticeRows, prefsFor, rowsFor } from '../notice-settings';

const mockUpsert = jest.fn<(rows: unknown[], options: unknown) => Promise<{ error: unknown }>>();
let mockProfile: Record<string, unknown> = {};
let mockPrefs: { type: string; channel: string; enabled: boolean }[] = [];

jest.mock('@/lib/supabase', () => ({
  getSupabase: () => ({
    from: (table: string) => {
      if (table === 'profiles') return { select: () => ({ eq: () => ({ single: () => Promise.resolve({ data: mockProfile, error: null }) }) }) };
      if (table === 'consents') return { select: () => ({ eq: () => ({ is: () => ({ in: () => Promise.resolve({ data: [], error: null }) }) }) }) };
      return { select: () => Promise.resolve({ data: mockPrefs, error: null }), upsert: (rows: unknown[], options: unknown) => mockUpsert(rows, options) };
    },
  }),
}));
jest.mock('@/lib/session', () => ({ useSession: () => ({ status: 'signed_in', session: { user: { id: 'akua' } } }) }));
jest.mock('@/lib/use-online', () => ({ useOnline: () => true }));
jest.mock('expo-router', () => ({ useRouter: () => ({ back: () => {}, canGoBack: () => true, replace: () => {} }) }));

function withQueries(children: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

describe('the notices a person can turn off', () => {
  it("gives everyone's rows, and each role's", () => {
    const ids = (worker: boolean, employer: boolean) => rowsFor({ worker, employer }).map((row) => row.id);
    expect(ids(true, false)).toEqual(['teamInvite', 'documents', 'crewInvited', 'contractEnded', 'siteLead', 'pinDecided', 'spots', 'reviews']);
    expect(ids(false, true)).toEqual(['teamInvite', 'documents', 'crewJoined', 'pinProposed', 'spotProposed', 'consentWithdrawn', 'siteLeadNeeded', 'inviteAccepted']);
    expect(ids(true, true)).toHaveLength(noticeRows.length);
  });

  it('counts a row on until one of its types is turned off on that channel', () => {
    const siteLead = noticeRows.find((row) => row.id === 'siteLead')!;
    expect(isOn(siteLead, 'push', [])).toBe(true);
    expect(isOn(siteLead, 'push', [{ type: 'site_lead.removed', channel: 'push', enabled: false }])).toBe(false);
    expect(isOn(siteLead, 'push', [{ type: 'site_lead.removed', channel: 'email', enabled: false }])).toBe(true);
    expect(prefsFor(siteLead, 'push', false)).toEqual([
      { type: 'site_lead.assigned', channel: 'push', enabled: false },
      { type: 'site_lead.removed', channel: 'push', enabled: false },
    ]);
  });
});

describe('the notice settings screen', () => {
  beforeEach(() => {
    mockUpsert.mockReset();
    // Like the table: a saved choice replaces the one for the same type and channel.
    mockUpsert.mockImplementation((rows) => {
      for (const row of rows as { type: string; channel: string; enabled: boolean }[]) {
        mockPrefs = [...mockPrefs.filter((pref) => !(pref.type === row.type && pref.channel === row.channel)), { type: row.type, channel: row.channel, enabled: row.enabled }];
      }
      return Promise.resolve({ error: null });
    });
    mockProfile = { id: 'akua', status: 'active', is_worker: true, is_employer: false, active_role: 'worker' };
    mockPrefs = [];
  });

  it("shows a worker's notices, not an employer's, all on at first", async () => {
    await render(withQueries(<NoticeSettingsRoute />));
    expect(await screen.findByText("You're added to a project")).toBeOnTheScreen();
    expect(screen.queryByText('A crew member confirms their work')).toBeNull();
    expect(screen.getByRole('checkbox', { name: "You're made a project's site lead, or stop being one" })).toBeChecked();
  });

  it("turns a kind of notice off for each of its types, and shows it off at once", async () => {
    await render(withQueries(<NoticeSettingsRoute />));
    const row = await screen.findByRole('checkbox', { name: 'Photo spots go live, change or stop' });
    await userEvent.setup().press(row);
    await waitFor(() => expect(screen.getByRole('checkbox', { name: 'Photo spots go live, change or stop' })).not.toBeChecked());
    expect(mockUpsert).toHaveBeenCalledWith(
      ['photo_spot.live', 'photo_spot.rebased', 'photo_spot.retired', 'photo_spot.rejected'].map((type) => ({ profile_id: 'akua', type, channel: 'push', enabled: false })),
      { onConflict: 'profile_id,type,channel' },
    );
  });

  it('keeps a choice made, and offers the team invite by email too', async () => {
    mockPrefs = [{ type: 'org_invite.received', channel: 'email', enabled: false }];
    await render(withQueries(<NoticeSettingsRoute />));
    expect(await screen.findByRole('checkbox', { name: 'Someone invites you to their team, by email too when they used your address' })).not.toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Someone invites you to their team' })).toBeChecked();
  });

  it('puts a choice back, and says why, when saving it fails', async () => {
    mockUpsert.mockResolvedValue({ error: { code: 'notification_prefs_limit', message: 'notification_prefs_limit' } });
    await render(withQueries(<NoticeSettingsRoute />));
    await userEvent.setup().press(await screen.findByRole('checkbox', { name: 'A contract of yours ends' }));
    expect(await screen.findByText("Your notice settings couldn't be saved. Contact Kraphtsmen if this keeps happening.")).toBeOnTheScreen();
    expect(screen.getByRole('checkbox', { name: 'A contract of yours ends' })).toBeChecked();
  });
});
