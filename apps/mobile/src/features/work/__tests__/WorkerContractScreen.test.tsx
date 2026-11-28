import { describe, expect, it, jest } from '@jest/globals';
import { render, screen, userEvent } from '@testing-library/react-native';

import type { TabItem } from '@/components/TabBar';
import { workerContractStates, type WorkerContractState } from '@/dev/fixtures/worker-contract';

import { WorkerContractScreen, type WorkerContractScreenProps } from '../WorkerContractScreen';

const tabs: TabItem[] = [
  { key: 'my-work', label: 'My work', icon: 'hard-hat', active: true, onPress: () => {} },
  { key: 'profile', label: 'Profile', icon: 'user-circle', onPress: () => {} },
];

function show(state: WorkerContractState, handlers: Partial<WorkerContractScreenProps> = {}) {
  return render(<WorkerContractScreen view={workerContractStates[state]} tabs={tabs} {...handlers} />);
}

describe("the worker's active contract, pilot mode", () => {
  it('shows its sections in the order section 14 sets for workers', async () => {
    await show('photos-to-take');

    const headings = screen.getAllByRole('heading').map((heading) => heading.props.children);

    expect(headings).toEqual([
      'House at Kasoa',
      'Today on site',
      'Spots still to photograph',
      'Waiting for you',
      'Milestone 2: Blockwork to lintel',
      'Your milestones',
      'Issues',
    ]);
  });

  it('gives the slab to the next spot to photograph once checked in', async () => {
    const onSlabAction = jest.fn();
    await show('photos-to-take', { onSlabAction });

    expect(screen.getByText('Checked in 07:12 · 2 of 4 spots photographed')).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Take photo: Columns' }));

    expect(onSlabAction).toHaveBeenCalledTimes(1);
  });

  // Regression: ISSUE-003, checked in before any spot was live, the slab read "Checked in 03:47 · 0 of 0
  // spots photographed". Found by /qa on 2026-11-28.
  // Report: .gstack/qa-reports/run-20261128T033757Z/qa-report-127.0.0.1-2026-11-28.md
  it('checked in before any spot is live, the slab gives the time without a count', async () => {
    const ready = workerContractStates['photos-to-take'] as Extract<WorkerContractScreenProps['view'], { status: 'ready' }>;
    await render(
      <WorkerContractScreen
        view={{ ...ready, contract: { ...ready.contract, slab: { kind: 'checked-in', at: '2026-10-30T07:12:00Z', done: 0, total: 0 }, spotsLeft: [] } }}
        tabs={tabs}
      />,
    );

    // Today's block and the slab each say it.
    expect(screen.getAllByText('Checked in 07:12')).toHaveLength(2);
    expect(screen.queryByText(/0 of 0 spots/)).toBeNull();
  });

  it('before check-in, the slab says so and its action checks in', async () => {
    await show('not-checked-in', { onSlabAction: jest.fn() });

    expect(screen.getByText('Not checked in today')).toBeOnTheScreen();
    expect(screen.getByText('Work starts at 07:00')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Check in' })).toBeOnTheScreen();
  });

  // FINDING-010 (/design-review, 2026-11-28): the start stayed in the future tense after it passed.
  it('once the hours have begun, says work started', async () => {
    const before = workerContractStates['not-checked-in'];
    if (before.status !== 'ready') throw new Error('the fixture is ready');
    await render(<WorkerContractScreen view={{ ...before, contract: { ...before.contract, now: '2026-10-30T07:25:00Z' } }} tabs={tabs} />);

    expect(screen.getByText('Work started at 07:00')).toBeOnTheScreen();
    expect(screen.queryByText('Work starts at 07:00')).toBeNull();
  });

  it('asks about a recorded payment with two equal answers, never in the slab', async () => {
    const onAnswerPayment = jest.fn();
    await show('photos-to-take', { onAnswerPayment });

    expect(screen.getByText('Your client recorded a payment of GHS 3,000 for milestone 1 on Thu 29 Oct.')).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Not received' }));
    expect(onAnswerPayment).toHaveBeenCalledWith('m1-payment', 'not-received');

    await userEvent.setup().press(screen.getByRole('link', { name: 'The amount was different' }));
    expect(onAnswerPayment).toHaveBeenLastCalledWith('m1-payment', 'different');
  });

  it('says when a payment has waited too long for an answer', async () => {
    await show('payment-overdue');

    expect(screen.getByText("You haven't answered")).toBeOnTheScreen();
  });

  it('says in plain words that the client pays directly, and approved work says so too', async () => {
    await show('photos-to-take');

    expect(screen.getByText('Your client pays you directly, outside the app. Kraphtsmen records your work.')).toBeOnTheScreen();
    expect(screen.getByText('Work approved. Your client pays you directly.')).toBeOnTheScreen();
  });

  it('describes the mason\'s line for screen readers', async () => {
    await show('photos-to-take');

    expect(screen.getByRole('img', { name: 'Milestone 2: 2 of 5 steps done' })).toBeOnTheScreen();
  });

  it('offline, a check-in waits on the phone, and submitting says it needs signal', async () => {
    await show('offline');
    expect(screen.getByText("You're offline. Showing what was saved at 07:40.")).toBeOnTheScreen();
    expect(screen.getByText('Saved on your phone. It will send when you have signal.')).toBeOnTheScreen();
    // FINDING-011: the photo taken since counts, and says it's still on the phone.
    expect(screen.getByText('1 photo saved on your phone. It will send when you have signal.')).toBeOnTheScreen();

    const onSlabAction = jest.fn();
    await render(
      <WorkerContractScreen view={{ ...workerContractStates['can-submit'], offlineSince: '2026-10-30T07:40:00Z' }} tabs={tabs} onSlabAction={onSlabAction} />,
    );
    await userEvent.setup().press(screen.getByRole('button', { name: "Needs signal. Try again when you're online.", disabled: true }));
    expect(onSlabAction).not.toHaveBeenCalled();
  });

  it("while it loads, says so; when it can't load, offers to try again", async () => {
    await show('loading');
    expect(screen.getByRole('progressbar', { name: 'Loading your work' })).toBeOnTheScreen();

    const onRetry = jest.fn();
    await show('error', { onRetry });
    await userEvent.setup().press(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
