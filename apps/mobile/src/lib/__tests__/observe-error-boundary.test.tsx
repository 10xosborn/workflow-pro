import { describe, expect, it, jest } from '@jest/globals';
import { render, screen, userEvent } from '@testing-library/react-native';
import { Observe } from 'expo-observe';

import { ErrorBoundary } from '@/app/_layout';

// Value: protects=a screen that throws while it draws shows Try again, and its error goes to Observe
// once, since a caught error never reaches Observe's handler for unhandled ones; fails_when=the
// report is dropped or repeated, or the boundary stops offering a retry; why_new=no test rendered
// the root error boundary; seam=none; no_claim=what Observe sends (the native module is mocked)
describe('the root error boundary', () => {
  it('shows Try again and reports the error to Observe once', async () => {
    const error = new Error('A screen failed to draw');
    const retry = jest.fn(() => Promise.resolve());
    await render(<ErrorBoundary error={error} retry={retry} />);

    expect(Observe.reportError).toHaveBeenCalledTimes(1);
    expect(Observe.reportError).toHaveBeenCalledWith(error);

    await userEvent.setup().press(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalledTimes(1);
    expect(Observe.reportError).toHaveBeenCalledTimes(1);
  });
});
