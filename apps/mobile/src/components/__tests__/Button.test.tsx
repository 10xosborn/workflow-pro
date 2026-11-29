import { describe, expect, it, jest } from '@jest/globals';
import { render, screen, userEvent } from '@testing-library/react-native';

import { Button, TextLink } from '../Button';

describe('Button', () => {
  it('takes a press, and reads its words and its amount as one phrase', async () => {
    const onPress = jest.fn();
    await render(<Button kind="primary" label="Approve and pay Kofi" trailing={{ pesewas: 594000 }} onPress={onPress} />);

    await userEvent.setup().press(screen.getByRole('button', { name: 'Approve and pay Kofi, GHS 5,940' }));

    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("doesn't take a press while it is switched off, and says it is off", async () => {
    const onPress = jest.fn();
    await render(<Button kind="primary" label="Submit milestone 2" disabled onPress={onPress} />);

    await userEvent.setup().press(screen.getByRole('button', { name: 'Submit milestone 2', disabled: true }));

    expect(onPress).not.toHaveBeenCalled();
  });

  it("keeps its label while it is busy, says it is busy, and doesn't take a second press", async () => {
    const onPress = jest.fn();
    await render(<Button kind="primary" label="Approve work" loading onPress={onPress} />);

    await userEvent.setup().press(screen.getByRole('button', { name: 'Approve work', busy: true }));

    expect(onPress).not.toHaveBeenCalled();
  });

  it('never sets white words on orange: the primary label is ink', async () => {
    await render(<Button kind="primary" label="Approve work" onPress={() => {}} />);

    expect(screen.getByText('Approve work')).toHaveStyle({ color: '#111111' });
  });

  it('stays the same control when it goes busy, so keyboard and screen-reader focus stay on it', async () => {
    const { rerender } = await render(<Button kind="primary" label="Approve work" onPress={() => {}} />);
    const before = screen.getByRole('button', { name: 'Approve work' });

    await rerender(<Button kind="primary" label="Approve work" loading onPress={() => {}} />);

    expect(screen.getByRole('button', { name: 'Approve work', busy: true })).toBe(before);
  });
});

describe('TextLink', () => {
  it('is a link that takes a press', async () => {
    const onPress = jest.fn();
    await render(<TextLink label="Record a payment made outside the app" onPress={onPress} />);

    await userEvent.setup().press(screen.getByRole('link', { name: 'Record a payment made outside the app' }));

    expect(onPress).toHaveBeenCalledTimes(1);
  });
});
