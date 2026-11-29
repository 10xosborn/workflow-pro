import { describe, expect, it, jest } from '@jest/globals';
import { render, screen, userEvent } from '@testing-library/react-native';

import { approvalStates, type ApprovalState } from '@/dev/fixtures/approval';

import { ApprovalScreen, type ApprovalScreenProps } from '../ApprovalScreen';

function show(state: ApprovalState, handlers: Partial<ApprovalScreenProps> = {}) {
  return render(<ApprovalScreen view={approvalStates[state]} {...handlers} />);
}

describe('the approval screen, pilot mode', () => {
  it('puts the note and the evidence before the money, and the one action in the slab', async () => {
    const onApprove = jest.fn();
    await show('waiting', { onApprove });

    const headings = screen.getAllByRole('heading').map((heading) => heading.props.children);
    expect(headings).toEqual(['Milestone 2: Blockwork to lintel', "Kofi's note", "Evidence from Kofi's contract", 'Payments you recorded']);

    await userEvent.setup().press(screen.getByRole('button', { name: 'Approve work' }));
    expect(onApprove).toHaveBeenCalledTimes(1);
  });

  it("gives the submission time in Ghana time and in the client's own", async () => {
    await show('waiting');

    expect(screen.getByText('Submitted by Kofi Mensah · Mon 26 Oct, 16:40 Ghana time, 12:40 in Detroit')).toBeOnTheScreen();
  });

  it('says plainly that approving moves no money, and that nothing approves by itself', async () => {
    await show('waiting');

    expect(screen.getByText("You pay Kofi outside the app. Approving records that the work is done. It doesn't send money.")).toBeOnTheScreen();
    expect(screen.getByText("While you pay outside the app, nothing approves by itself. You'll get reminders.")).toBeOnTheScreen();
  });

  it('shows the evidence as figures, and what has been recorded against the agreed amount', async () => {
    await show('waiting');

    expect(screen.getByText("Kofi's photos across 4 spots")).toBeOnTheScreen();
    expect(screen.getByText('41')).toBeOnTheScreen();
    expect(screen.getByText('Recorded GHS 3,000 of GHS 6,000, confirmed GHS 3,000')).toBeOnTheScreen();
  });

  it('keeps its label while approving, and takes no second press', async () => {
    const onApprove = jest.fn();
    await show('approving', { onApprove });

    await userEvent.setup().press(screen.getByRole('button', { name: 'Approve work', busy: true }));

    expect(onApprove).not.toHaveBeenCalled();
  });

  it('once approved, moves the slab on to recording the payment', async () => {
    const onRecordPayment = jest.fn();
    await show('approved', { onRecordPayment });

    expect(screen.getByText("Work approved. Record the payment once you've paid Kofi.")).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Record the payment' }));

    expect(onRecordPayment).toHaveBeenCalledTimes(1);
  });

  it('offline: approving and asking for changes say they need signal, and recording a payment is hidden', async () => {
    const onApprove = jest.fn();
    const onRequestChanges = jest.fn();
    await show('offline', { onApprove, onRequestChanges, onRecordPayment: jest.fn() });

    const blocked = screen.getAllByRole('button', { name: "Needs signal. Try again when you're online.", disabled: true });
    expect(blocked).toHaveLength(2);
    for (const button of blocked) await userEvent.setup().press(button);

    expect(onApprove).not.toHaveBeenCalled();
    expect(onRequestChanges).not.toHaveBeenCalled();
    expect(screen.queryByRole('link', { name: 'Record a payment made outside the app' })).toBeNull();
  });

  it("while it loads, says so; when it can't load, offers to try again", async () => {
    await show('loading');
    expect(screen.getByRole('progressbar', { name: 'Loading the work to approve' })).toBeOnTheScreen();

    const onRetry = jest.fn();
    await show('error', { onRetry });
    await userEvent.setup().press(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
