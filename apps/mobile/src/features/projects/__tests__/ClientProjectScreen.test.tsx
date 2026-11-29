import { describe, expect, it, jest } from '@jest/globals';
import { render, screen, userEvent } from '@testing-library/react-native';

import type { TabItem } from '@/components/TabBar';
import { clientProjectStates, type ClientProjectState } from '@/dev/fixtures/client-project';

import { ClientProjectScreen, type ClientProjectScreenProps } from '../ClientProjectScreen';

const tabs: TabItem[] = [
  { key: 'projects', label: 'Projects', icon: 'house', active: true, onPress: () => {} },
  { key: 'account', label: 'Account', icon: 'user-circle', onPress: () => {} },
];

function show(state: ClientProjectState, handlers: Partial<ClientProjectScreenProps> = {}) {
  return render(<ClientProjectScreen view={clientProjectStates[state]} tabs={tabs} renderPhoto={() => null} {...handlers} />);
}

describe("the client's project screen, before anyone is in", () => {
  // FINDING-010 (/design-review, 2026-11-28): the start stayed in the future tense after it passed.
  it('says when work starts, and once the hours have begun, that work started', async () => {
    const record = clientProjectStates['site-record'];
    const at = (now: string) => ({ ...record, project: { ...record.project, now, day: { kind: 'today' as const, startsAt: '07:00' } } });
    const { rerender } = await render(<ClientProjectScreen view={at('2026-11-23T06:40:00Z')} tabs={tabs} renderPhoto={() => null} />);
    expect(screen.getByText(/^Work starts at 07:00 Ghana time · /)).toBeOnTheScreen();

    await rerender(<ClientProjectScreen view={at('2026-11-23T07:25:00Z')} tabs={tabs} renderPhoto={() => null} />);
    expect(screen.getByText(/^Work started at 07:00 Ghana time · /)).toBeOnTheScreen();
  });
});

describe("the client's project screen", () => {
  it('gives the slab to the pilot item that has waited longest, and its action opens it', async () => {
    const onSlabAction = jest.fn();
    await show('item-waiting', { onSlabAction });

    expect(screen.getByText('Kofi has waited 4 days for milestone 2')).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('button', { name: "Review Kofi's milestone 2" }));

    expect(onSlabAction).toHaveBeenCalledTimes(1);
  });

  it('shows its sections in the order section 14 of the plan sets', async () => {
    await show('item-waiting');

    const headings = screen.getAllByRole('heading').map((heading) => heading.props.children);

    expect(headings).toEqual([
      'House at Kasoa',
      "Who's on site today",
      'Photos by spot',
      'Waiting for you',
      'This week',
      'Issues',
      'Payments recorded outside the app',
    ]);
  });

  it("says times are Ghana time, and how they compare with the client's own", async () => {
    await show('item-waiting');

    expect(screen.getByText('Fri 30 Oct · Times are Ghana time, 4 hours ahead of Detroit')).toBeOnTheScreen();
  });

  it('says in plain words that the money is paid outside the app', async () => {
    await show('item-waiting');

    expect(screen.getByText("You pay this crew outside the app. Kraphtsmen records the work. It doesn't hold or send the money.")).toBeOnTheScreen();
  });

  it('puts the proof strip under each photo', async () => {
    await show('item-waiting');

    expect(screen.getByText('Fri 30 Oct · 07:30 Ghana time · Kofi · during the 07:12 check-in · 31 m from the site pin · ±12 m')).toBeOnTheScreen();
  });

  it('writes what has been recorded and confirmed, and lets the client record a payment', async () => {
    const onRecordPayment = jest.fn();
    await show('item-waiting', { onRecordPayment });

    expect(screen.getByText('Recorded GHS 3,000 of GHS 6,000, confirmed GHS 3,000')).toBeOnTheScreen();
    expect(screen.getByText('Nothing recorded yet')).toBeOnTheScreen();
    await userEvent.setup().press(screen.getAllByRole('link', { name: 'Record a payment made outside the app' })[0]);

    expect(onRecordPayment).toHaveBeenCalledWith('kofi-m2');
  });

  it('lists each week of a weekly contract on its own row, and records against the week pressed', async () => {
    const onRecordPayment = jest.fn();
    const project = clientProjectStates['item-waiting'].project;
    const week = (id: string, endsOn: string) => ({
      id, contractId: 'yaw', name: 'Yaw', item: { kind: 'week' as const, endsOn }, agreed: 60000, recorded: 0, confirmed: 0,
    });
    const payments = [week('yaw-week-to-24-oct', '2026-10-24T12:00:00Z'), week('yaw-week-to-31-oct', '2026-10-31T12:00:00Z')];
    await render(
      <ClientProjectScreen view={{ status: 'ready', project: { ...project, payments } }} tabs={tabs} renderPhoto={() => null} onRecordPayment={onRecordPayment} />,
    );

    expect(screen.getByText('Yaw · Week to Sat 24 Oct')).toBeOnTheScreen();
    expect(screen.getByText('Yaw · Week to Sat 31 Oct')).toBeOnTheScreen();
    await userEvent.setup().press(screen.getAllByRole('link', { name: 'Record a payment made outside the app' })[1]);

    expect(onRecordPayment).toHaveBeenCalledWith('yaw-week-to-31-oct');
  });

  it('offline: says when the saved copy is from, and an action that needs signal says so instead of running', async () => {
    const onSlabAction = jest.fn();
    await show('offline', { onSlabAction, onRecordPayment: jest.fn() });

    expect(screen.getByText("You're offline. Showing what was saved at 07:40.")).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('button', { name: "Needs signal. Try again when you're online.", disabled: true }));

    expect(onSlabAction).not.toHaveBeenCalled();
    expect(screen.queryByRole('link', { name: 'Record a payment made outside the app' })).toBeNull();
  });

  it('while it loads, shows the shape of the rows and says it is loading', async () => {
    await show('loading');

    expect(screen.getByRole('progressbar', { name: 'Loading the project' })).toBeOnTheScreen();
  });

  it("when it can't load, says so and offers to try again", async () => {
    const onRetry = jest.fn();
    await show('error', { onRetry });

    expect(screen.getByText("This project couldn't load. Check your signal, then try again.")).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Try again' }));

    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('before the crew is added, says so and offers no orange action', async () => {
    await show('no-crew', { onSlabAction: jest.fn() });

    expect(screen.getByText('Waiting for Kraphtsmen to add your crew')).toBeOnTheScreen();
    expect(screen.getByText('No one works on this project yet. Kraphtsmen adds your crew.')).toBeOnTheScreen();
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  it('shows no control that has nothing to do', async () => {
    await show('item-waiting');

    expect(screen.queryAllByRole('button')).toHaveLength(0);
    expect(screen.queryAllByRole('link')).toHaveLength(0);
  });
});
