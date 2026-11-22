import { describe, expect, it, jest } from '@jest/globals';
import { render, screen, userEvent } from '@testing-library/react-native';
import * as Haptics from 'expo-haptics';

import { checkInStates, type CheckInState } from '@/dev/fixtures/check-in';

jest.mock('expo-haptics', () => ({
  notificationAsync: jest.fn(() => Promise.resolve()),
  impactAsync: jest.fn(() => Promise.resolve()),
  NotificationFeedbackType: { Success: 'success' },
  ImpactFeedbackStyle: { Light: 'light' },
}));

import { CheckInScreen, type CheckInScreenProps } from '../CheckInScreen';

function show(state: CheckInState, handlers: Partial<CheckInScreenProps> = {}) {
  return render(<CheckInScreen view={checkInStates[state]} {...handlers} />);
}

describe('check-in', () => {
  it('while the fix improves, says how accurate it is, and "Check in" waits', async () => {
    const onCheckIn = jest.fn();
    await show('improving', { onCheckIn });

    expect(screen.getByText('Finding your location · accurate to 24 m')).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Check in', busy: true }));
    expect(onCheckIn).not.toHaveBeenCalled();
  });

  it('with a good fix inside the ring, says how far and how accurate, and records the check-in', async () => {
    await show('checked-in', { onCheckIn: jest.fn() });

    expect(screen.getByRole('img', { name: '18 m from the site pin, accurate to 6 m' })).toBeOnTheScreen();
    expect(screen.getByText('Checked in 07:12')).toBeOnTheScreen();
    // Nothing left to do, so the slab has no action.
    expect(screen.queryByRole('button', { name: 'Check in' })).toBeNull();
  });

  it('outside the ring, offers to check in anyway, saying it will be checked', async () => {
    const onCheckInAnyway = jest.fn();
    await show('outside', { onCheckInAnyway });

    expect(screen.getByText('140 m from the site pin')).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Check in anyway. It will be checked before it counts.' }));
    expect(onCheckInAnyway).toHaveBeenCalledTimes(1);
  });

  it('with a poor fix, trying again comes first and checking in anyway is the quieter choice', async () => {
    const onTryAgain = jest.fn();
    await show('poor-accuracy', { onTryAgain, onCheckInAnyway: jest.fn() });

    expect(screen.getByText('Your location is only accurate to 60 m')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Check in anyway. It will be checked before it counts.' })).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Try again' }));
    expect(onTryAgain).toHaveBeenCalledTimes(1);
  });

  it('tells the worker plainly what they can fix', async () => {
    await show('test-location');
    expect(screen.getByText('Your phone reported a test location. Turn it off to check in.')).toBeOnTheScreen();

    await show('no-location');
    expect(screen.getByText("We couldn't get your location. Step outside and try again.")).toBeOnTheScreen();

    await show('clock-out');
    expect(screen.getByText("Your phone's clock is 4 minutes out. Turn on automatic date and time.")).toBeOnTheScreen();
  });

  it('names a proposed pin, a pin placed by hand, and no pin at all', async () => {
    await show('proposed-pin');
    expect(screen.getByText('31 m from the proposed site pin')).toBeOnTheScreen();

    await show('pin-by-hand');
    expect(screen.getByText('18 m from the site pin, placed by hand')).toBeOnTheScreen();

    await show('no-pin');
    expect(screen.getByText('No site pin yet. Your check-in records where you are.')).toBeOnTheScreen();
  });

  it('offline, keeps the check-in on the phone and says so', async () => {
    await show('offline');

    expect(screen.getByText('Saved on your phone. It will send when you have signal.')).toBeOnTheScreen();
  });

  it('opens the site in the maps app, and goes back to the contract', async () => {
    const onOpenMaps = jest.fn();
    const onBack = jest.fn();
    await show('checked-in', { onOpenMaps, onBack });
    const user = userEvent.setup();

    await user.press(screen.getByRole('link', { name: 'Open in Maps' }));
    await user.press(screen.getByRole('button', { name: 'Back to House at Kasoa' }));

    expect(onOpenMaps).toHaveBeenCalledTimes(1);
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('gives the success tick at the moment of checking in, once', async () => {
    const success = jest.mocked(Haptics.notificationAsync);
    success.mockClear();
    const { rerender } = await render(<CheckInScreen view={checkInStates.improving} />);
    expect(success).not.toHaveBeenCalled();

    await rerender(<CheckInScreen view={checkInStates['checked-in']} />);

    expect(success).toHaveBeenCalledTimes(1);
  });

  it("gives no success tick when the screen opens on a check-in that's already done", async () => {
    const success = jest.mocked(Haptics.notificationAsync);
    success.mockClear();

    await render(<CheckInScreen view={checkInStates['checked-in']} />);

    expect(success).not.toHaveBeenCalled();
  });

  it('before measuring, says why there is nothing to check in yet, with no drawing', async () => {
    await show('not-started', { onCheckIn: jest.fn() });
    expect(screen.getByText('Check-ins start on Mon 23 Nov')).toBeOnTheScreen();
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Check in' })).toBeNull();

    await show('already-in');
    expect(screen.getByText('You checked in at 07:12.')).toBeOnTheScreen();
    expect(screen.getByText('Checked in 07:12')).toBeOnTheScreen();
  });

  it('with consent off, leads to the consent settings; with the permission off or approximate, to the phone settings', async () => {
    const onOpenConsent = jest.fn();
    const onOpenSettings = jest.fn();
    const user = userEvent.setup();

    await show('consent-off', { onOpenConsent, onOpenSettings });
    expect(screen.getByText('Turn on location for check-ins in Settings')).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Turn on location' }));
    expect(onOpenConsent).toHaveBeenCalledTimes(1);

    await show('permission-off', { onOpenConsent, onOpenSettings });
    expect(screen.getByText("Let WorkFlow Pro use your location in your phone's settings, then check in.")).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Open phone settings' }));

    await show('approximate', { onOpenConsent, onOpenSettings });
    expect(screen.getByText('Turn on precise location to check in')).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Open phone settings' }));
    expect(onOpenSettings).toHaveBeenCalledTimes(2);
  });

  it('a clock more than 10 minutes out says the check-in will be checked', async () => {
    await show('clock-held');
    expect(screen.getByText("Your phone's clock is 25 minutes out. This check-in will be checked before it counts.")).toBeOnTheScreen();

    await show('clock-out');
    expect(screen.getByText("Your phone's clock is 4 minutes out. Turn on automatic date and time.")).toBeOnTheScreen();
  });

  it("when check-in can't load, says so and offers to try again", async () => {
    const onRetry = jest.fn();
    await show('error', { onRetry });

    expect(screen.getByText("Check-in couldn't load. Check your signal, then try again.")).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
