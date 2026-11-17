import { describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen, userEvent } from '@testing-library/react-native';

import { DeleteAccountScreen } from '../DeleteAccountScreen';

describe('DeleteAccountScreen', () => {
  it('says what goes and what stays before anything happens', async () => {
    const onDelete = jest.fn();
    await render(<DeleteAccountScreen view={{ status: 'confirm', deleting: false }} onDelete={onDelete} onBack={() => {}} />);

    expect(screen.getByText("Your name, phone number and email are removed, and you can't sign in to this account again.")).toBeOnTheScreen();
    expect(screen.getByText('Contract, work and payment records stay, without your details, because the other side relies on them.')).toBeOnTheScreen();

    await userEvent.setup().press(screen.getByRole('button', { name: 'Delete my account' }));
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it('offers a way to keep the account', async () => {
    const onBack = jest.fn();
    await render(<DeleteAccountScreen view={{ status: 'confirm', deleting: false }} onDelete={() => {}} onBack={onBack} />);

    await userEvent.setup().press(screen.getByRole('link', { name: 'Keep my account' }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it("asks for the code it texted when the sign-in is too old, and deletes once it's in", async () => {
    const onConfirmCode = jest.fn();
    await render(
      <DeleteAccountScreen view={{ status: 'code', sentTo: '024 123 4567', code: '48291', working: false }} onConfirmCode={onConfirmCode} onBack={() => {}} />,
    );

    expect(screen.getByText("To check it's you, enter the code we texted to 024 123 4567.")).toBeOnTheScreen();
    fireEvent.changeText(screen.getByLabelText('Code from the text'), '482913');
    expect(onConfirmCode).toHaveBeenCalledWith('482913');
  });

  it("asks an email account for its password, and won't go on without one", async () => {
    await render(<DeleteAccountScreen view={{ status: 'password', password: '', working: false }} onConfirmPassword={() => {}} onBack={() => {}} />);

    expect(screen.getByRole('button', { name: 'Confirm and delete', disabled: true })).toBeOnTheScreen();
  });

  it("doesn't delete while offline", async () => {
    await render(<DeleteAccountScreen view={{ status: 'confirm', deleting: false }} offline onDelete={() => {}} onBack={() => {}} />);

    expect(screen.getByRole('button', { name: 'Delete my account', disabled: true })).toBeOnTheScreen();
    expect(screen.getByText("You're offline. Deleting your account needs signal.")).toBeOnTheScreen();
  });

  it('says when the deletion failed', async () => {
    await render(<DeleteAccountScreen view={{ status: 'confirm', deleting: false, error: "Your account couldn't be deleted. Try again." }} onBack={() => {}} />);

    expect(screen.getByRole('alert')).toHaveTextContent("Your account couldn't be deleted. Try again.");
  });
});
