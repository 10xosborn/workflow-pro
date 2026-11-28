import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, userEvent } from '@testing-library/react-native';

import ConsentsRoute from '@/app/(app)/settings/consents';

import { AccountScreen } from '../AccountScreen';
import { consentsOf } from '../consents';
import { ConsentsScreen } from '../ConsentsScreen';

describe('location and photo consent', () => {
  it('is on with a live row, and given once any row exists', () => {
    expect(consentsOf([])).toEqual({ location: { on: false, given: false }, photos: { on: false, given: false } });
    expect(
      consentsOf([
        { kind: 'location_at_check_in', withdrawn_at: '2026-11-20T10:00:00Z' },
        { kind: 'location_at_check_in', withdrawn_at: null },
        { kind: 'site_photos', withdrawn_at: '2026-11-21T10:00:00Z' },
      ]),
    ).toEqual({ location: { on: true, given: true }, photos: { on: false, given: true } });
  });
});

const both = { location: { on: true, given: true }, photos: { on: false, given: true } };

describe('ConsentsScreen', () => {
  it('asks before turning one off, and turns one on at once', async () => {
    const onTurnOff = jest.fn();
    const onTurnOn = jest.fn();
    await render(<ConsentsScreen view={{ status: 'ready', consents: both }} onBack={() => {}} onTurnOn={onTurnOn} onTurnOff={onTurnOff} />);
    const user = userEvent.setup();

    await user.press(screen.getByRole('button', { name: 'Turn off' }));
    expect(onTurnOff).not.toHaveBeenCalled();
    expect(screen.getByText(/^Turn off location at check-in\? You can't check in while it's off\./)).toBeOnTheScreen();

    await user.press(screen.getByRole('link', { name: 'Keep it on' }));
    expect(screen.queryByText(/^Turn off location at check-in\?/)).toBeNull();

    await user.press(screen.getByRole('button', { name: 'Turn off' }));
    await user.press(screen.getByRole('button', { name: 'Turn off' }));
    expect(onTurnOff).toHaveBeenCalledWith('location');

    expect(screen.getByText("You can't take site photos while this is off.")).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Turn on' }));
    expect(onTurnOn).toHaveBeenCalledWith('photos');
  });

  it('needs signal to change either', async () => {
    const onTurnOn = jest.fn();
    await render(<ConsentsScreen view={{ status: 'ready', consents: both }} offline onBack={() => {}} onTurnOn={onTurnOn} onTurnOff={() => {}} />);

    expect(screen.getByText("You're offline. Turning these on or off needs signal.")).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Turn on', disabled: true }));
    expect(onTurnOn).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Turn off', disabled: true })).toBeOnTheScreen();
  });

  it('says what went wrong under the consent that failed', async () => {
    await render(
      <ConsentsScreen
        view={{ status: 'ready', consents: both, failed: { consent: 'photos', message: 'No signal. Try again when you have signal.' } }}
        onBack={() => {}}
      />,
    );
    expect(screen.getByText('No signal. Try again when you have signal.')).toBeOnTheScreen();
  });

  it('is reached from the Account screen', async () => {
    const onOpenConsents = jest.fn();
    await render(
      <AccountScreen view={{ status: 'ready', role: 'worker', signedInWith: '024 123 4567', switching: false, signingOut: false }} onOpenConsents={onOpenConsents} />,
    );
    await userEvent.setup().press(screen.getByRole('link', { name: 'Your consent to location and photos' }));
    expect(onOpenConsents).toHaveBeenCalledTimes(1);
  });

  it("the slab's one fact says which are on, as one sentence", async () => {
    const consents = (location: boolean, photos: boolean) => ({ location: { on: location, given: true }, photos: { on: photos, given: true } });
    const { rerender } = await render(<ConsentsScreen view={{ status: 'ready', consents: consents(true, true) }} onBack={() => {}} />);
    expect(screen.getByText('Location and photos are on')).toBeOnTheScreen();
    await rerender(<ConsentsScreen view={{ status: 'ready', consents: consents(true, false) }} onBack={() => {}} />);
    expect(screen.getByText('Location is on, photos are off')).toBeOnTheScreen();
    await rerender(<ConsentsScreen view={{ status: 'ready', consents: consents(false, true) }} onBack={() => {}} />);
    expect(screen.getByText('Location is off, photos are on')).toBeOnTheScreen();
    await rerender(<ConsentsScreen view={{ status: 'ready', consents: consents(false, false) }} onBack={() => {}} />);
    expect(screen.getByText('Location and photos are off')).toBeOnTheScreen();
  });

  it('shows loading, then a way to try again', async () => {
    const onRetry = jest.fn();
    const { rerender } = await render(<ConsentsScreen view={{ status: 'loading' }} onBack={() => {}} onRetry={onRetry} />);
    expect(screen.getByLabelText('Loading your consent')).toBeOnTheScreen();

    await rerender(<ConsentsScreen view={{ status: 'error' }} onBack={() => {}} onRetry={onRetry} />);
    await userEvent.setup().press(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});

// The consent settings route against a database held here: its rows, and what withdraw_consent does.
type Row = { kind: string; withdrawn_at: string | null };
let mockRows: Row[] = [];
const mockInserts: unknown[] = [];
const mockRpcCalls: [string, unknown][] = [];

jest.mock('@/lib/supabase', () => ({
  getSupabase: () => ({
    from: () => ({
      select: () => ({ eq: () => ({ in: () => Promise.resolve({ data: mockRows, error: null }) }) }),
      insert: (row: { kind: string }) => {
        mockInserts.push(row);
        mockRows = [...mockRows, { kind: row.kind, withdrawn_at: null }];
        return Promise.resolve({ error: null });
      },
    }),
    rpc: (name: string, args: { p_kind: string }) => {
      mockRpcCalls.push([name, args]);
      mockRows = mockRows.map((row) => (row.kind === args.p_kind ? { ...row, withdrawn_at: '2026-11-23T08:00:00Z' } : row));
      return Promise.resolve({ data: null, error: null });
    },
  }),
}));
jest.mock('@/lib/session', () => ({ useSession: () => ({ status: 'signed_in', session: { user: { id: 'worker-1' } } }) }));
jest.mock('@/lib/use-online', () => ({ useOnline: () => true }));
jest.mock('expo-router', () => ({ useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {}, canGoBack: () => true }) }));

describe('the consent settings route', () => {
  beforeEach(() => {
    mockRows = [{ kind: 'location_at_check_in', withdrawn_at: null }];
    mockInserts.length = 0;
    mockRpcCalls.length = 0;
  });

  it('gives photo consent with a new row, and withdraws location through withdraw_consent', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } } });
    await render(
      <QueryClientProvider client={client}>
        <ConsentsRoute />
      </QueryClientProvider>,
    );
    const user = userEvent.setup();

    await user.press(await screen.findByRole('button', { name: 'Turn on' }));
    expect(mockInserts).toEqual([{ profile_id: 'worker-1', kind: 'site_photos', version: 1 }]);
    // Both on now, so each offers to turn off.
    expect(await screen.findAllByRole('button', { name: 'Turn off' })).toHaveLength(2);

    await user.press(screen.getAllByRole('button', { name: 'Turn off' })[0]);
    await user.press(screen.getAllByRole('button', { name: 'Turn off' })[0]);
    expect(mockRpcCalls).toEqual([['withdraw_consent', { p_kind: 'location_at_check_in' }]]);
    expect(await screen.findByText("You can't check in while this is off.")).toBeOnTheScreen();
  });
});
