import { describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen, userEvent } from '@testing-library/react-native';
import { useState } from 'react';

import { CheckRow } from '../CheckRow';
import { ChoiceBlock } from '../ChoiceBlock';
import { Input } from '../Input';
import { OTPInput } from '../OTPInput';

function TypedInput() {
  const [value, setValue] = useState('');
  return <Input label="Phone number" value={value} onChangeText={setValue} />;
}

describe('Input', () => {
  it('is named by its label and takes typing', async () => {
    await render(<TypedInput />);

    await userEvent.setup().type(screen.getByLabelText('Phone number'), '024');

    expect(screen.getByLabelText('Phone number')).toHaveDisplayValue('024');
  });

  it('says what is wrong, out loud, under the field', async () => {
    await render(<Input label="Phone number" value="024" onChangeText={() => {}} error="A Ghana mobile number has 10 digits." />);

    expect(screen.getByRole('alert')).toHaveTextContent('A Ghana mobile number has 10 digits.');
  });

  it('hides a password until asked to show it', async () => {
    await render(<Input label="Password" value="secret-1234" onChangeText={() => {}} secret />);
    expect(screen.getByLabelText('Password')).toHaveProp('secureTextEntry', true);

    await userEvent.setup().press(screen.getByRole('button', { name: 'Show password' }));

    expect(screen.getByLabelText('Password')).toHaveProp('secureTextEntry', false);
    expect(screen.getByRole('button', { name: 'Hide password' })).toBeOnTheScreen();
  });
});

describe('OTPInput', () => {
  it('keeps only digits, as many as the code has', async () => {
    const onChangeText = jest.fn();
    await render(<OTPInput label="Code from the text" value="" onChangeText={onChangeText} />);

    await fireEvent.changeText(screen.getByLabelText('Code from the text'), '48 29-13 77');

    expect(onChangeText).toHaveBeenCalledWith('482913');
  });

  it('confirms once the last digit is in, as when the phone pastes the code', async () => {
    const onComplete = jest.fn();
    await render(<OTPInput label="Code from the text" value="48291" onChangeText={() => {}} onComplete={onComplete} />);

    await fireEvent.changeText(screen.getByLabelText('Code from the text'), '482913');

    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onComplete).toHaveBeenCalledWith('482913');
  });

  it('shows each digit in its own box, and the error under them', async () => {
    await render(<OTPInput label="Code from the text" value="48" onChangeText={() => {}} error="That code doesn't match." />);

    expect(screen.getByText('4')).toBeOnTheScreen();
    expect(screen.getByText('8')).toBeOnTheScreen();
    expect(screen.getByRole('alert')).toHaveTextContent("That code doesn't match.");
  });
});

describe('ChoiceBlock', () => {
  it('is a choice that says whether it is chosen', async () => {
    const onPress = jest.fn();
    await render(<ChoiceBlock title="I work on site" selected={false} onPress={onPress} />);

    await userEvent.setup().press(screen.getByRole('radio', { name: 'I work on site', checked: false }));

    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('reads as chosen once picked', async () => {
    await render(<ChoiceBlock title="I run a project" selected onPress={() => {}} />);

    expect(screen.getByRole('radio', { name: 'I run a project', checked: true })).toBeOnTheScreen();
  });
});

describe('CheckRow', () => {
  it('is a tick box named by its statement, with its link beside it', async () => {
    const onPress = jest.fn();
    const onRead = jest.fn();
    await render(<CheckRow label="I agree to the terms of use" checked={false} onPress={onPress} link={{ label: 'Read the terms of use', onPress: onRead }} />);
    const user = userEvent.setup();

    await user.press(screen.getByRole('checkbox', { name: 'I agree to the terms of use', checked: false }));
    await user.press(screen.getByRole('link', { name: 'Read the terms of use' }));

    expect(onPress).toHaveBeenCalledTimes(1);
    expect(onRead).toHaveBeenCalledTimes(1);
  });
});
