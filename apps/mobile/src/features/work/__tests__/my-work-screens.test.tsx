import { describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen, userEvent } from '@testing-library/react-native';

import type { TabItem } from '@/components/TabBar';
import { myWorkStates } from '@/dev/fixtures/my-work';
import type { ConfirmWorkView } from '@/features/work/my-work';

import { ConfirmWorkScreen } from '../ConfirmWorkScreen';
import { MyWorkScreen } from '../MyWorkScreen';
import { WorkerContractScreen } from '../WorkerContractScreen';

const tabs: TabItem[] = [
  { key: 'my-work', label: 'My work', icon: 'hard-hat', active: true, onPress: () => {} },
  { key: 'account', label: 'Account', icon: 'user-circle', onPress: () => {} },
];

function showConfirm(view: ConfirmWorkView, offline = false) {
  const handlers = { onConfirm: jest.fn(), onSomethingWrong: jest.fn(), onReasonChange: jest.fn(), onSend: jest.fn(), onKeep: jest.fn() };
  return { handlers, rendered: render(<ConfirmWorkScreen view={view} tabs={tabs} offline={offline} {...handlers} />) };
}

describe('"Confirm your work"', () => {
  it('shows the terms the admin recorded, who added the worker, and that the client pays outside the app', async () => {
    await showConfirm(myWorkStates['confirm-weekly'].view).rendered;

    for (const words of [
      'Confirm your work',
      'Check these are the terms you agreed.',
      'House at Kasoa',
      'Kasoa, Central',
      'Mason',
      'Mon to Sat',
      '07:00 to 16:00 Ghana time',
      'Mon 23 Nov',
      "Your client pays you directly, outside the app. WorkFlow Pro records the work. It doesn't hold or send the money.",
      "Confirming records what you agreed. It isn't a signed contract.",
      'Akosua Mensah added you to their crew',
    ]) {
      expect(screen.getByText(words)).toBeOnTheScreen();
    }
    // The pay is set as money (the figure, then its unit in words) and read aloud as one phrase.
    expect(screen.getByText('GHS 450')).toBeOnTheScreen();
    expect(screen.getByText('a week')).toBeOnTheScreen();
    expect(screen.getByLabelText('GHS 450 a week')).toBeOnTheScreen();
  });

  it('reads a day rate as a day, and lists days that do not run on', async () => {
    await showConfirm(myWorkStates['confirm-daily'].view).rendered;
    expect(screen.getByLabelText('GHS 70 a day')).toBeOnTheScreen();
    expect(screen.getByText('Mon, Wed, Fri')).toBeOnTheScreen();
  });

  it("without the client's name or an area, leaves them out", async () => {
    await showConfirm(myWorkStates['confirm-no-client-name'].view).rendered;
    expect(screen.getByText('You were added to a crew')).toBeOnTheScreen();
    expect(screen.queryByText('Area')).toBeNull();
  });

  it('confirms from the slab, and has "Something\'s not right" as the quiet way out', async () => {
    const { handlers, rendered } = showConfirm(myWorkStates['confirm-weekly'].view);
    await rendered;
    const user = userEvent.setup();
    await user.press(screen.getByRole('button', { name: 'Confirm' }));
    expect(handlers.onConfirm).toHaveBeenCalledTimes(1);
    await user.press(screen.getByRole('button', { name: "Something's not right" }));
    expect(handlers.onSomethingWrong).toHaveBeenCalledTimes(1);
  });

  it('offline, says it needs signal and holds the confirmation', async () => {
    await showConfirm(myWorkStates['confirm-offline'].view, true).rendered;
    expect(screen.getByText("Needs signal. Try again when you're online.")).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Confirm' })).toBeDisabled();
  });

  it('says a refusal in words', async () => {
    await showConfirm(myWorkStates['confirm-refused'].view).rendered;
    expect(screen.getByText('This invite has already been answered, withdrawn or has run out.')).toBeOnTheScreen();
  });

  it('asks what is not right, says who reads the note before it is written, and sends it', async () => {
    const { handlers, rendered } = showConfirm(myWorkStates['reason-empty'].view);
    await rendered;
    // Clients read the crew through project_crew(), which leaves the note out (the owner's narrow reads).
    expect(screen.getByText('WorkFlow Pro gets your note.')).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByLabelText("What isn't right?"), 'We agreed GHS 500 a week.');
    expect(handlers.onReasonChange).toHaveBeenCalledWith('We agreed GHS 500 a week.');
    const user = userEvent.setup();
    await user.press(screen.getByRole('button', { name: 'Send your note' }));
    expect(handlers.onSend).toHaveBeenCalledTimes(1);
    await user.press(screen.getByRole('button', { name: 'Go back to the terms' }));
    expect(handlers.onKeep).toHaveBeenCalledTimes(1);
  });

  it('says when the note is empty', async () => {
    await showConfirm(myWorkStates['reason-problem'].view).rendered;
    expect(screen.getByText("Say what isn't right.")).toBeOnTheScreen();
  });
});

describe('My work', () => {
  it('with no work yet, says so and offers to look again', async () => {
    const onRetry = jest.fn();
    await render(<MyWorkScreen view={myWorkStates['list-empty'].view} tabs={tabs} onRetry={onRetry} />);
    expect(screen.getByText('No work yet. When someone adds you to their crew, it shows here.')).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Check again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("lists each engagement with when its work happens, counts them in the slab, and opens one", async () => {
    const onOpen = jest.fn();
    await render(<MyWorkScreen view={myWorkStates['list-several'].view} tabs={tabs} onOpen={onOpen} />);
    expect(screen.getByText('Mason · for Akosua Mensah')).toBeOnTheScreen();
    expect(screen.getByText('Your work starts Mon 23 Nov')).toBeOnTheScreen();
    expect(screen.getByText('Mason · for Ama Boateng')).toBeOnTheScreen();
    expect(screen.getByText('Working today, 08:00 to 17:00')).toBeOnTheScreen();
    expect(screen.getByText("You're on 2 crews")).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByLabelText('Shop at Weija'));
    expect(onOpen).toHaveBeenCalledWith('shop-contract');
  });

  it('after a note about the terms, says it went', async () => {
    await render(<MyWorkScreen view={myWorkStates['list-empty-sent'].view} tabs={tabs} notice="Sent. WorkFlow Pro has your note." />);
    expect(screen.getByText('Sent. WorkFlow Pro has your note.')).toBeOnTheScreen();
  });

  it("when it can't load, says so and offers to try again", async () => {
    const onRetry = jest.fn();
    await render(<MyWorkScreen view={myWorkStates['list-error'].view} tabs={tabs} onRetry={onRetry} />);
    expect(screen.getByText("Your work couldn't load. Check your signal, then try again.")).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});

describe('the contract before its first check-in', () => {
  it('shows the pilot notice and the terms, says when the work starts, and has nothing to press', async () => {
    await render(<WorkerContractScreen view={myWorkStates['contract-starts'].view} tabs={tabs} />);
    expect(screen.getAllByRole('heading').map((heading) => heading.props.children)).toEqual(['House at Kasoa', 'Your terms']);
    expect(screen.getByText('Mason · for Akosua Mensah')).toBeOnTheScreen();
    expect(screen.getByText('Your client pays you directly, outside the app. WorkFlow Pro records your work.')).toBeOnTheScreen();
    expect(screen.getByLabelText('GHS 450 a week')).toBeOnTheScreen();
    expect(screen.getByText('Your work starts Mon 23 Nov')).toBeOnTheScreen();
    expect(screen.queryByText('Today on site')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it("on a working day gives the day's hours, and after them the next working day", async () => {
    await render(<WorkerContractScreen view={myWorkStates['contract-today'].view} tabs={tabs} />);
    expect(screen.getByText('Working today, 07:00 to 16:00')).toBeOnTheScreen();
    await render(<WorkerContractScreen view={myWorkStates['contract-next-day'].view} tabs={tabs} />);
    expect(screen.getByText('Next working day Wed 25 Nov')).toBeOnTheScreen();
  });

  it("without the client's name, names just the work", async () => {
    await render(<WorkerContractScreen view={myWorkStates['contract-no-client-name'].view} tabs={tabs} />);
    expect(screen.getByText('Mason')).toBeOnTheScreen();
  });

  it('opened from the list, leads back to it', async () => {
    const onPress = jest.fn();
    await render(<WorkerContractScreen view={myWorkStates['contract-today'].view} tabs={tabs} back={{ label: 'Back to My work', onPress }} />);
    await userEvent.setup().press(screen.getByRole('button', { name: 'Back to My work' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});
