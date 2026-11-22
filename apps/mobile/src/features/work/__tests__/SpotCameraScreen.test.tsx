import { describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen, userEvent } from '@testing-library/react-native';
import { View } from 'react-native';

import { spotCameraStates, type SpotCameraState } from '@/dev/fixtures/spot-camera';

import { SpotCameraScreen, type SpotCameraScreenProps } from '../SpotCameraScreen';

function show(state: SpotCameraState, handlers: Partial<SpotCameraScreenProps> = {}) {
  return render(
    <SpotCameraScreen
      view={spotCameraStates[state]}
      viewfinder={<View testID="viewfinder" />}
      reference={<View testID="reference" />}
      still={<View testID="still" />}
      {...handlers}
    />,
  );
}

describe('the spot camera', () => {
  it('with no open check-in, says to check in first, and the slab checks in', async () => {
    const onCheckIn = jest.fn();
    await show('check-in-first', { onCheckIn, onTakePhoto: jest.fn() });
    expect(screen.getByText('Check in first to take site photos.')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Take photo' })).toBeNull();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Check in' }));
    expect(onCheckIn).toHaveBeenCalledTimes(1);
  });

  it('once the check-in has ended, offers to check in again; with photo consent off, leads to the consent settings', async () => {
    const onCheckIn = jest.fn();
    const onOpenConsent = jest.fn();
    const user = userEvent.setup();
    await show('check-in-ended', { onCheckIn, onOpenConsent });
    expect(screen.getByText('Your check-in has ended. Check in again to take photos.')).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Check in again' }));
    expect(onCheckIn).toHaveBeenCalledTimes(1);

    await show('consent-off', { onCheckIn, onOpenConsent });
    expect(screen.getByText('Turn on site photos in Settings to take photos.')).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Turn on site photos' }));
    expect(onOpenConsent).toHaveBeenCalledTimes(1);

    await show('spot-gone', { onCheckIn, onOpenConsent });
    expect(screen.getByText("This spot isn't on the list any more.")).toBeOnTheScreen();
  });

  it('with the phone nearly full, takes no more photos', async () => {
    await show('storage-low', { onTakePhoto: jest.fn() });
    expect(screen.getByText('Your phone is almost full. Photos waiting to send are kept; free some space to take more.')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Take photo' })).toBeNull();
  });

  it('takes an optional caption with the photo, and says while it saves', async () => {
    const onChangeCaption = jest.fn();
    await show('captured-caption', { onChangeCaption, onUsePhoto: jest.fn(), onRetake: jest.fn() });
    expect(screen.getByDisplayValue('Second course of blocks laid')).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByLabelText('Caption (optional)'), 'Second course');
    expect(onChangeCaption).toHaveBeenCalledWith('Second course');

    await show('saving', { onChangeCaption, onUsePhoto: jest.fn(), onRetake: jest.fn() });
    expect(screen.getByRole('button', { name: 'Use photo', busy: true })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Retake', disabled: true })).toBeOnTheScreen();
  });

  it("when the spot can't load, says so and offers to try again", async () => {
    const onRetry = jest.fn();
    await show('error', { onRetry });
    expect(screen.getByText("This spot couldn't load. Check your signal, then try again.")).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('says which spot and how many are done, and takes the photo from the slab', async () => {
    const onTakePhoto = jest.fn();
    await show('framing', { onTakePhoto });

    expect(screen.getByText('Columns · 2 of 4 spots today')).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Take photo' }));

    expect(onTakePhoto).toHaveBeenCalledTimes(1);
  });

  it('shows the reference faintly over the view, and clearly while the picture is held', async () => {
    await show('framing');
    const overlay = () => screen.getByTestId('reference').parent;
    const picture = screen.getByRole('img', { name: 'Camera view of Columns' });

    expect(overlay()).toHaveStyle({ opacity: 0.35 });
    // Finger down, then up: the press events a hold sends, one at a time.
    await fireEvent(picture, 'pressIn');
    expect(overlay()).toHaveStyle({ opacity: 1 });
    await fireEvent(picture, 'pressOut');
    expect(overlay()).toHaveStyle({ opacity: 0.35 });
  });

  it('after the shot, keeping it is the slab\'s action and retaking is the quieter one', async () => {
    const onUsePhoto = jest.fn();
    const onRetake = jest.fn();
    await show('captured', { onUsePhoto, onRetake });
    const user = userEvent.setup();

    expect(screen.getByRole('img', { name: 'Your photo of Columns' })).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Retake' }));
    await user.press(screen.getByRole('button', { name: 'Use photo' }));

    expect(onRetake).toHaveBeenCalledTimes(1);
    expect(onUsePhoto).toHaveBeenCalledTimes(1);
  });

  it('with no reference saved on the phone, says so and takes the photo anyway', async () => {
    await show('no-reference', { onTakePhoto: jest.fn() });

    expect(screen.getByText('No reference saved on this phone. Take the photo anyway.')).toBeOnTheScreen();
    expect(screen.queryByTestId('reference')).toBeNull();
    expect(screen.getByRole('button', { name: 'Take photo' })).toBeOnTheScreen();
  });

  it('with the camera turned off, says where to turn it on and opens Settings', async () => {
    const onOpenSettings = jest.fn();
    await show('camera-off', { onOpenSettings, onTakePhoto: jest.fn() });

    expect(screen.getByText('Turn on the camera for WorkFlow Pro in Settings to take site photos.')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Take photo' })).toBeNull();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Open Settings' }));

    expect(onOpenSettings).toHaveBeenCalledTimes(1);
  });

  it('warns when the phone is almost full', async () => {
    await show('storage-low');

    expect(screen.getByText('Your phone is almost full. Photos waiting to send are kept; free some space to take more.')).toBeOnTheScreen();
  });

  it('while the camera starts, says so and offers no photo yet', async () => {
    await show('starting', { onTakePhoto: jest.fn() });

    expect(screen.getByRole('progressbar', { name: 'Starting the camera', busy: true })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Take photo' })).toBeNull();
  });
});
