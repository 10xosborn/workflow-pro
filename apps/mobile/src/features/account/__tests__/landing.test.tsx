import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import Start from '@/app/index';
import type { TabItem } from '@/components/TabBar';
import { useRoleTabs, type TabKey } from '@/lib/tabs';

const mockRedirect = jest.fn();
const mockReplace = jest.fn();
const mockDismissTo = jest.fn();
let mockRole: 'employer' | 'worker' = 'employer';

jest.mock('@/lib/app-env', () => ({ fixturesMode: false }));
jest.mock('@/lib/session', () => ({ useSession: () => ({ status: 'signed_in', session: { user: { id: 'person-1' } } }) }));
// A finished setup: active, a role chosen, 18+ confirmed and both documents agreed.
jest.mock('@/features/account/queries', () => ({
  useAccount: () => ({
    data: { profile: { status: 'active', active_role: mockRole, age_confirmed_at: '2026-11-19T09:00:00Z' }, agreed: { terms: true, privacy: true } },
  }),
}));
jest.mock('expo-router', () => ({
  Redirect: ({ href }: { href: unknown }) => {
    mockRedirect(href);
    return null;
  },
  useRouter: () => ({ replace: (to: unknown) => mockReplace(to), dismissTo: (to: unknown) => mockDismissTo(to) }),
}));

describe('where a set-up person lands', () => {
  beforeEach(() => {
    mockRedirect.mockReset();
    mockReplace.mockReset();
  });

  it('sends an employer to Projects, marked as the start so one project opens straight away', async () => {
    mockRole = 'employer';
    await render(<Start />);
    expect(mockRedirect).toHaveBeenCalledWith({ pathname: '/projects', params: { from: 'start' } });
  });

  it('sends a worker to My work', async () => {
    mockRole = 'worker';
    await render(<Start />);
    expect(mockRedirect).toHaveBeenCalledWith('/work');
  });
});

describe('the tabs each role gets', () => {
  let tabs: TabItem[] | undefined;
  function Probe({ role, active }: { role: 'employer' | 'worker' | null; active: TabKey }) {
    tabs = useRoleTabs(role, active);
    return <Text>{(tabs ?? []).map((tab) => `${tab.label}${tab.active ? '*' : ''}`).join(' | ')}</Text>;
  }

  beforeEach(() => {
    mockReplace.mockReset();
    mockDismissTo.mockReset();
    tabs = undefined;
  });

  it('gives an employer Projects and Account, the Projects tab leading to the list', async () => {
    await render(<Probe role="employer" active="projects" />);
    expect(screen.getByText('Projects* | Account')).toBeOnTheScreen();
    tabs?.[0].onPress();
    expect(mockReplace).toHaveBeenCalledWith('/projects');
  });

  it('gives a worker My work and Profile, each leading to its screen', async () => {
    await render(<Probe role="worker" active="profile" />);
    expect(screen.getByText('My work | Profile*')).toBeOnTheScreen();
    tabs?.[0].onPress();
    tabs?.[1].onPress();
    expect(mockReplace.mock.calls).toEqual([['/work']]);
    expect(mockDismissTo.mock.calls).toEqual([['/profile']]);
  });

  it("keeps a worker's Profile tab lit on the account screen, which opens from it", async () => {
    await render(<Probe role="worker" active="account" />);
    expect(screen.getByText('My work | Profile*')).toBeOnTheScreen();
  });

  // Regression: QA-004, Profile then Account then the Profile tab stacked a second Profile screen
  // Found by /qa on 2026-11-29
  // Report: .gstack/qa-reports/run-20261129T201301Z/qa-report-127.0.0.1-2026-11-29.md
  it('takes a worker from the account screen back to the Profile beneath it, adding no second one', async () => {
    await render(<Probe role="worker" active="account" />);
    tabs?.[1].onPress();
    expect(mockDismissTo).toHaveBeenCalledWith('/profile');
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('gives no tabs before a role is chosen', async () => {
    await render(<Probe role={null} active="account" />);
    expect(tabs).toBeUndefined();
  });
});
