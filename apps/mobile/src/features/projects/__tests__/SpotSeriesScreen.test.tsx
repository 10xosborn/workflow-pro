import { describe, expect, it, jest } from '@jest/globals';
import { render, screen, userEvent } from '@testing-library/react-native';
import * as Haptics from 'expo-haptics';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { spotSeriesStates, type SpotSeriesState } from '@/dev/fixtures/spot-series';

jest.mock('expo-haptics', () => ({
  selectionAsync: jest.fn(() => Promise.resolve()),
  impactAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: 'light' },
}));

import { SpotSeriesScreen, type SpotSeriesScreenProps } from '../SpotSeriesScreen';

// The app's root layout puts the gesture root around every screen.
function show(state: SpotSeriesState, handlers: Partial<SpotSeriesScreenProps> = {}) {
  return render(
    <GestureHandlerRootView>
      <SpotSeriesScreen view={spotSeriesStates[state]('front')} renderPhoto={() => null} {...handlers} />
    </GestureHandlerRootView>,
  );
}

describe('one spot, day by day', () => {
  it('opens on the latest day with a photo, under its proof strip', async () => {
    await show('ready');

    expect(screen.getByText('Fri 30 Oct · 07:30 Ghana time · Kofi · during the 07:12 check-in · 31 m from the site pin · ±12 m')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Next day', disabled: true })).toBeOnTheScreen();
  });

  it('steps back a day at a time, and says when the day is being checked', async () => {
    await show('ready');
    const user = userEvent.setup();

    await user.press(screen.getByRole('button', { name: 'Previous day' }));
    // In the frame, beside the first photo in the comparison, and in the list.
    expect(screen.getAllByText('Check-in under review')).toHaveLength(3);

    await user.press(screen.getByRole('button', { name: 'Previous day' }));
    expect(screen.getByText('Wed 28 Oct · 07:30 Ghana time · Yaw · during the 07:12 check-in · 31 m from the site pin · ±12 m')).toBeOnTheScreen();
  });

  it('shows a day picked from the list, and says when it has no photo', async () => {
    await show('ready');

    await userEvent.setup().press(screen.getByRole('button', { name: 'No photo on Mon 26 Oct' }));

    // In the frame and in the list.
    expect(screen.getAllByText('No photo on Mon 26 Oct')).toHaveLength(2);
  });

  it('marks a photo that arrived on a later day and was reviewed', async () => {
    await show('ready');

    await userEvent.setup().press(screen.getByText('Fri 23 Oct'));

    expect(screen.getByText('Taken Fri 23 Oct, received Sat 24 Oct · reviewed')).toBeOnTheScreen();
  });

  it('says how many photos wait for review, and on how many scheduled days the spot was photographed', async () => {
    await show('ready');

    expect(screen.getByText("1 photo is from a check-in whose location couldn't be confirmed. It's waiting for review and isn't counted yet.")).toBeOnTheScreen();
    expect(screen.getByText('Photographed on 8 of 11 scheduled days')).toBeOnTheScreen();
  });

  it('goes back to the project, and its label says where to', async () => {
    const onBack = jest.fn();
    await show('ready', { onBack });

    await userEvent.setup().press(screen.getByRole('button', { name: 'Back to House at Kasoa' }));

    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it("while it loads, says so; when it can't load, offers to try again", async () => {
    await show('loading');
    expect(screen.getByRole('progressbar', { name: "Loading this spot's photos" })).toBeOnTheScreen();

    const onRetry = jest.fn();
    await show('error', { onRetry });
    await userEvent.setup().press(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('ticks when the client moves to another day, not when the photos finish loading', async () => {
    const tick = jest.mocked(Haptics.selectionAsync);
    tick.mockClear();
    const at = (state: SpotSeriesState) => (
      <GestureHandlerRootView>
        <SpotSeriesScreen view={spotSeriesStates[state]('front')} renderPhoto={() => null} />
      </GestureHandlerRootView>
    );
    const { rerender } = await render(at('loading'));

    await rerender(at('ready'));
    expect(tick).not.toHaveBeenCalled();

    await userEvent.setup().press(screen.getByRole('button', { name: 'Previous day' }));
    expect(tick).toHaveBeenCalledTimes(1);
  });
});
