import { describe, expect, it, jest } from '@jest/globals';
import { render, screen, userEvent } from '@testing-library/react-native';

import { Banner } from '../Banner';
import { Block } from '../Block';
import { Money } from '../Money';
import { PlumbBob } from '../PlumbBob';
import { StatusPill } from '../StatusPill';
import { Text } from '../Text';

describe('Money', () => {
  it('writes whole cedis without decimals and keeps the pesewas when there are some', async () => {
    await render(
      <>
        <Money pesewas={420000} testID="whole" />
        <Money pesewas={441050} testID="with-pesewas" />
      </>,
    );

    // A no-break space keeps "GHS" and the figure together. The text is matched exactly, with no
    // clean-up of spaces, so a plain space would fail.
    const exactly = { normalizer: (text: string) => text };
    expect(screen.getByText('GHS 4,200', exactly)).toBeOnTheScreen();
    expect(screen.getByText('GHS 4,410.50', exactly)).toBeOnTheScreen();
  });

  it('is green-text, except ink on orange and white on blue', async () => {
    await render(
      <>
        <Money pesewas={100} testID="plain" />
        <Money pesewas={100} tone="on-orange" testID="on-orange" />
        <Money pesewas={100} tone="on-blue" testID="on-blue" />
      </>,
    );

    expect(screen.getByTestId('plain')).toHaveStyle({ color: '#0F6E56', fontFamily: 'Barlow' });
    expect(screen.getByTestId('on-orange')).toHaveStyle({ color: '#111111' });
    expect(screen.getByTestId('on-blue')).toHaveStyle({ color: '#FFFFFF' });
  });
});

describe('Block', () => {
  it('is one control when it can be pressed', async () => {
    const onPress = jest.fn();
    await render(
      <Block onPress={onPress} accessibilityLabel="Week to Sat 24 Oct">
        <Text>Week to Sat 24 Oct</Text>
      </Block>,
    );

    await userEvent.setup().press(screen.getByRole('button', { name: 'Week to Sat 24 Oct' }));

    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('refuses to sit inside another block', async () => {
    const quiet = jest.spyOn(console, 'error').mockImplementation(() => {});
    const nested = (
      <Block>
        <Block>
          <Text>Inner</Text>
        </Block>
      </Block>
    );

    await expect(render(nested)).rejects.toThrow('no block inside a block');

    quiet.mockRestore();
  });
});

describe('StatusPill', () => {
  it('shows its word in the colour of its tone', async () => {
    await render(<StatusPill tone="in-review" icon="hourglass" label="In review" />);

    expect(screen.getByText('In review')).toHaveStyle({ color: '#004E89' });
  });
});

describe('PlumbBob', () => {
  it('says what it is waiting for, and that it is still waiting', async () => {
    await render(<PlumbBob accessibilityLabel="Finding your location" />);

    expect(screen.getByRole('progressbar', { name: 'Finding your location', busy: true })).toBeOnTheScreen();
  });

  it('stops saying it is busy once the fact has arrived', async () => {
    await render(<PlumbBob settled accessibilityLabel="18 m from the site pin" />);

    expect(screen.getByRole('progressbar', { name: '18 m from the site pin', busy: false })).toBeOnTheScreen();
  });
});

describe('Banner', () => {
  it('shows its sentence', async () => {
    await render(<Banner message="You pay this crew outside the app." />);

    expect(screen.getByText('You pay this crew outside the app.')).toBeOnTheScreen();
  });
});
