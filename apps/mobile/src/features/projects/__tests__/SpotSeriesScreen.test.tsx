import { describe, expect, it, jest } from '@jest/globals';
import { render, screen, userEvent } from '@testing-library/react-native';
import * as Haptics from 'expo-haptics';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { spotSeriesFor, spotSeriesStates, type SpotSeriesState } from '@/dev/fixtures/spot-series';

jest.mock('expo-haptics', () => ({
  selectionAsync: jest.fn(() => Promise.resolve()),
  impactAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: 'light' },
}));

import type { SpotSeriesView } from '../spot-series';
import { SpotSeriesScreen, type SpotSeriesScreenProps } from '../SpotSeriesScreen';

// The app's root layout puts the gesture root around every screen.
function at(view: SpotSeriesView, handlers: Partial<SpotSeriesScreenProps> = {}) {
  return (
    <GestureHandlerRootView>
      <SpotSeriesScreen view={view} renderPhoto={() => null} {...handlers} />
    </GestureHandlerRootView>
  );
}
const show = (state: SpotSeriesState, handlers: Partial<SpotSeriesScreenProps> = {}) => render(at(spotSeriesStates[state]('front'), handlers));

describe('one spot, day by day', () => {
  it('opens on the latest day with a photo, under its proof strip', async () => {
    await show('ready');

    expect(screen.getByText('Fri 30 Oct · 07:30 Ghana time · Kofi · during the 07:12 check-in · 31 m from the site pin · ±12 m')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Next day', disabled: true })).toBeOnTheScreen();
  });

  it('opens on the day it was asked to, such as the one the project screen showed', async () => {
    await show('ready', { initialDate: '2026-10-27T12:00:00Z' });

    expect(screen.getByText('Tue 27 Oct · 07:30 Ghana time · Kofi · during the 07:12 check-in · 31 m from the site pin · ±12 m')).toBeOnTheScreen();
  });

  it('steps back a day at a time; a photo being checked shows, and says so without saying why', async () => {
    await show('ready');
    const user = userEvent.setup();

    await user.press(screen.getByRole('button', { name: 'Previous day' }));
    expect(screen.getByText('Thu 29 Oct · 07:30 Ghana time · Kofi · during the 07:12 check-in · 31 m from the site pin · ±12 m')).toBeOnTheScreen();
    // Under the photo, and on its day in the list.
    expect(screen.getAllByText('Being checked')).toHaveLength(2);

    await user.press(screen.getByRole('button', { name: 'Previous day' }));
    expect(screen.getByText('Wed 28 Oct · 07:30 Ghana time · Yaw · during the 07:12 check-in · 31 m from the site pin · ±12 m')).toBeOnTheScreen();
  });

  it('says when a photo was kept flagged in review and doesn\'t count', async () => {
    await show('kept-flagged');

    await userEvent.setup().press(screen.getByText('Wed 28 Oct'));

    expect(screen.getAllByText("Doesn't count")).toHaveLength(2);
    expect(screen.getByText('Photographed on 7 of 11 scheduled days')).toBeOnTheScreen();
  });

  it('shows a day picked from the list, and says when it has no photo', async () => {
    await show('ready');

    await userEvent.setup().press(screen.getByRole('button', { name: 'No photo on Mon 26 Oct' }));

    // In the frame and in the list.
    expect(screen.getAllByText('No photo on Mon 26 Oct')).toHaveLength(2);
  });

  it('keeps the day picked when earlier days arrive', async () => {
    const all = spotSeriesFor('front');
    const latest: SpotSeriesView = { status: 'ready', series: { ...all, days: all.days.slice(4), earlier: true } };
    const { rerender } = await render(at(latest));

    await userEvent.setup().press(screen.getByRole('button', { name: 'No photo on Mon 26 Oct' }));
    await rerender(at({ status: 'ready', series: all }));

    expect(screen.getAllByText('No photo on Mon 26 Oct')).toHaveLength(2);
  });

  it('marks a photo that arrived on a later day and was reviewed', async () => {
    await show('ready');

    await userEvent.setup().press(screen.getByText('Fri 23 Oct'));

    expect(screen.getByText('Taken Fri 23 Oct, received Sat 24 Oct · reviewed')).toBeOnTheScreen();
  });

  it('says how many days wait for review, and on how many scheduled days the spot was photographed', async () => {
    await show('ready');

    expect(screen.getByText("1 day's photo is being checked, so it isn't counted yet.")).toBeOnTheScreen();
    expect(screen.getByText('Photographed on 8 of 11 scheduled days')).toBeOnTheScreen();
  });

  it('reads earlier days on asking, shows them on their way, and offers to try again when they fail', async () => {
    const onEarlier = jest.fn();
    const user = userEvent.setup();
    const { rerender } = await show('earlier-days', { onEarlier });
    await user.press(screen.getByRole('button', { name: 'Show earlier days' }));
    expect(onEarlier).toHaveBeenCalledTimes(1);

    await rerender(at(spotSeriesStates['earlier-loading']('front'), { onEarlier }));
    expect(screen.getByRole('button', { name: 'Show earlier days', busy: true })).toBeOnTheScreen();

    await rerender(at(spotSeriesStates['earlier-failed']('front'), { onEarlier }));
    expect(screen.getByText("The earlier days couldn't load. Check your signal, then try again.")).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Try again' }));
    expect(onEarlier).toHaveBeenCalledTimes(2);
  });

  it('with every day read, offers no earlier ones', async () => {
    await show('ready', { onEarlier: () => {} });

    expect(screen.queryByRole('button', { name: 'Show earlier days' })).toBeNull();
  });

  it('before its first working day, says so', async () => {
    await show('no-days');

    expect(screen.getByText('No working days since this spot went live. Each one shows here with its photo.')).toBeOnTheScreen();
    expect(screen.getByText('No working days yet')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Previous day' })).toBeNull();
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
    const { rerender } = await render(at(spotSeriesStates.loading('front')));

    await rerender(at(spotSeriesStates.ready('front')));
    expect(tick).not.toHaveBeenCalled();

    await userEvent.setup().press(screen.getByRole('button', { name: 'Previous day' }));
    expect(tick).toHaveBeenCalledTimes(1);
  });
});
