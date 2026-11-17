import { describe, expect, it, jest } from '@jest/globals';
import { render, screen, userEvent } from '@testing-library/react-native';

import { ScreenError } from '../ScreenError';

describe('ScreenError', () => {
  it('says plainly that the screen went wrong, and offers to try again', async () => {
    const onRetry = jest.fn();
    await render(<ScreenError onRetry={onRetry} />);

    expect(screen.getByText('Something went wrong on this screen. Try again.')).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Try again' }));

    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
