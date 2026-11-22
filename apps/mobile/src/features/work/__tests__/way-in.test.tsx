import { describe, expect, it, jest } from '@jest/globals';
import { render, screen, userEvent } from '@testing-library/react-native';

import { wayInStep, type WayInState } from '../way-in';
import { WayInScreen } from '../WayInScreen';

const first: WayInState = { consents: { location: false, photos: false }, locationGiven: false, location: 'undetermined', camera: 'undetermined' };

describe('the way in before the first check-in', () => {
  it('asks for consent, then each permission the phone has not asked for, in order', () => {
    expect(wayInStep(first)).toBe('consent');
    expect(wayInStep({ ...first, consents: { location: true, photos: true }, locationGiven: true })).toBe('location');
    expect(wayInStep({ ...first, consents: { location: true, photos: true }, locationGiven: true, location: 'granted' })).toBe('camera');
    expect(wayInStep({ consents: { location: true, photos: true }, locationGiven: true, location: 'granted', camera: 'denied' })).toBeNull();
  });

  it('skips the camera without photo consent, and an answered prompt either way', () => {
    expect(wayInStep({ ...first, consents: { location: true, photos: false }, locationGiven: true, location: 'denied' })).toBeNull();
  });

  it('leaves consent withdrawn since to the check-in, which points to the settings', () => {
    expect(wayInStep({ ...first, locationGiven: true })).toBeNull();
  });

  it('waits while what decides it is read', () => {
    expect(wayInStep({ ...first, locationGiven: undefined })).toBe('reading');
    expect(wayInStep({ ...first, consents: { location: true, photos: true }, location: null })).toBe('reading');
    expect(wayInStep({ ...first, consents: { location: true, photos: true }, location: 'granted', camera: null })).toBe('reading');
  });
});

describe('WayInScreen', () => {
  it('needs the location tick to go on, and gives photo consent only when ticked', async () => {
    const onAgree = jest.fn();
    await render(<WayInScreen step="consent" projectName="House at Kasoa" onAgree={onAgree} onBack={() => {}} />);
    const user = userEvent.setup();

    await user.press(screen.getByRole('button', { name: 'Continue', disabled: true }));
    expect(onAgree).not.toHaveBeenCalled();

    await user.press(screen.getByRole('checkbox', { name: 'I agree to my location being read when I check in' }));
    await user.press(screen.getByRole('button', { name: 'Continue' }));
    expect(onAgree).toHaveBeenLastCalledWith(['location']);

    await user.press(screen.getByRole('checkbox', { name: 'I agree to my site photos being kept on the record' }));
    await user.press(screen.getByRole('button', { name: 'Continue' }));
    expect(onAgree).toHaveBeenLastCalledWith(['location', 'photos']);
  });

  it('needs signal to agree', async () => {
    await render(<WayInScreen step="consent" projectName="House at Kasoa" offline onAgree={() => {}} />);
    expect(screen.getByText("You're offline. Agreeing needs signal, this once.")).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: "Needs signal. Try again when you're online.", disabled: true })).toBeOnTheScreen();
  });

  it('says what the phone will ask before it asks', async () => {
    const onContinue = jest.fn();
    const { rerender } = await render(<WayInScreen step="location" projectName="House at Kasoa" onContinue={onContinue} />);
    expect(screen.getByText("Keep 'Precise' on")).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Continue' }));
    expect(onContinue).toHaveBeenCalledTimes(1);

    await rerender(<WayInScreen step="camera" projectName="House at Kasoa" onContinue={onContinue} />);
    expect(screen.getByText(/^Next, your phone asks whether WorkFlow Pro may use the camera/)).toBeOnTheScreen();
  });
});
