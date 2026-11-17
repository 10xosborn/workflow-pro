import { describe, expect, it, jest } from '@jest/globals';
import { render, screen, userEvent } from '@testing-library/react-native';

import { emailProblem, normaliseEmail, passwordProblem } from '../credentials';
import { EmailScreen } from '../EmailScreen';
import { ResetPasswordScreen } from '../ResetPasswordScreen';

describe('the address and password checks', () => {
  it('take an ordinary address, and say what is wrong with others', () => {
    expect(emailProblem('client.abroad@example.com')).toBeNull();
    expect(emailProblem('  ')).toBe('empty');
    expect(emailProblem('client.abroad@')).toBe('malformed');
    expect(emailProblem('client abroad@example.com')).toBe('malformed');
  });

  it("hold a new password to Auth's rule: 10 characters, letters and digits", () => {
    expect(passwordProblem('site-diary-2026')).toBeNull();
    expect(passwordProblem('')).toBe('empty');
    expect(passwordProblem('diary-26')).toBe('short');
    expect(passwordProblem('sitediaryonly')).toBe('needsLettersAndDigits');
    expect(passwordProblem('2026202620')).toBe('needsLettersAndDigits');
  });

  it('count letters beyond English, such as Twi', () => {
    expect(passwordProblem('ɛɔɛɔɛɔɛɔ12')).toBeNull();
  });

  it('keep addresses in lower case, as Auth does', () => {
    expect(normaliseEmail(' Client.Abroad@Example.COM ')).toBe('client.abroad@example.com');
  });
});

describe('EmailScreen', () => {
  const props = {
    email: 'client.abroad@example.com',
    password: 'site-diary-2026',
    onChangeEmail: () => {},
    onChangePassword: () => {},
    working: false,
    onSwitchMode: () => {},
    onForgotPassword: () => {},
    onBack: () => {},
  };

  it('signs in, and offers a new password and a new account', async () => {
    const onSubmit = jest.fn();
    const onForgotPassword = jest.fn();
    await render(<EmailScreen {...props} mode="sign-in" onSubmit={onSubmit} onForgotPassword={onForgotPassword} />);
    const user = userEvent.setup();

    await user.press(screen.getByRole('link', { name: 'Forgot your password?' }));
    await user.press(screen.getByRole('button', { name: 'Sign in' }));

    expect(onForgotPassword).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('link', { name: "I'm new here: create an account" })).toBeOnTheScreen();
  });

  it('gives the password rule when creating an account', async () => {
    await render(<EmailScreen {...props} mode="sign-up" onSubmit={() => {}} />);

    expect(screen.getByRole('heading', { name: 'Create an account' })).toBeOnTheScreen();
    expect(screen.getByText('At least 10 characters, with letters and numbers.')).toBeOnTheScreen();
    expect(screen.queryByRole('link', { name: 'Forgot your password?' })).toBeNull();
  });

  it('shows what went wrong with the attempt', async () => {
    await render(<EmailScreen {...props} mode="sign-in" onSubmit={() => {}} error="That email and password don't match. Check them, or reset your password." />);

    expect(screen.getByRole('alert')).toHaveTextContent("That email and password don't match. Check them, or reset your password.");
  });
});

describe('ResetPasswordScreen', () => {
  const props = {
    sentTo: 'client.abroad@example.com',
    onChangeCode: () => {},
    onChangePassword: () => {},
    saving: false,
    resendIn: 0,
    resending: false,
    onResend: () => {},
    onBack: () => {},
  };

  it("can't save until the code is whole and a password is typed", async () => {
    await render(<ResetPasswordScreen {...props} code="7301" password="" onSave={() => {}} />);

    expect(screen.getByRole('button', { name: 'Save new password', disabled: true })).toBeOnTheScreen();
  });

  it('saves the new password with the code in one press', async () => {
    const onSave = jest.fn();
    await render(<ResetPasswordScreen {...props} code="730184" password="new-site-diary-2026" onSave={onSave} />);

    await userEvent.setup().press(screen.getByRole('button', { name: 'Save new password' }));

    expect(screen.getByText('We emailed a 6-digit code to client.abroad@example.com. If it isn\'t there, look in your spam folder.')).toBeOnTheScreen();
    expect(onSave).toHaveBeenCalledTimes(1);
  });
});
