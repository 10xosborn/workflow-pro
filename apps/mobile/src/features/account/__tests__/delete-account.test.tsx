import { describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen, userEvent } from '@testing-library/react-native';

import { DeleteAccountScreen, type DeleteAccountView } from '../DeleteAccountScreen';

const codeView: DeleteAccountView = { status: 'code', sentTo: '024 123 4567', code: '', working: false, resendIn: 60, resending: false };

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
    await render(<DeleteAccountScreen view={{ ...codeView, code: '48291' }} onConfirmCode={onConfirmCode} onBack={() => {}} />);

    expect(screen.getByText("To check it's you, enter the code we texted to 024 123 4567.")).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByLabelText('Code from the text'), '482913');
    expect(onConfirmCode).toHaveBeenCalledWith('482913');
  });

  // A code typed while offline, or one that failed, needs a way on besides the last digit; a text
  // that never comes needs another code.
  it('confirms the code with a button too, and sends a new code once the wait is over', async () => {
    const onConfirmCode = jest.fn();
    const onResendCode = jest.fn();
    await render(<DeleteAccountScreen view={{ ...codeView, code: '482913', resendIn: 0 }} onConfirmCode={onConfirmCode} onResendCode={onResendCode} onBack={() => {}} />);

    await userEvent.setup().press(screen.getByRole('button', { name: 'Confirm and delete' }));
    expect(onConfirmCode).toHaveBeenCalledWith('482913');
    await userEvent.setup().press(screen.getByRole('link', { name: 'Send a new code' }));
    expect(onResendCode).toHaveBeenCalledTimes(1);
  });

  it("waits before another code may be sent, and won't confirm part of a code", async () => {
    await render(<DeleteAccountScreen view={{ ...codeView, code: '4829', resendIn: 42 }} onConfirmCode={() => {}} onResendCode={() => {}} onBack={() => {}} />);

    expect(screen.getByText('You can ask for a new code in 42 seconds.')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Confirm and delete', disabled: true })).toBeOnTheScreen();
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

  // The owner's answer of 3 Dec 2026: the admin who joined first takes over, named before anything happens.
  it('names who takes over each company the person owns', async () => {
    const companies = {
      status: 'ready' as const,
      companies: [
        { orgId: 'o-1', orgName: 'Darko Works Ltd', successor: { name: 'Kwame Nkansah' }, hasTeam: true },
        { orgId: 'o-2', orgName: 'Mensah Joinery', successor: { name: null }, hasTeam: true },
        { orgId: 'o-3', orgName: 'Annor Builders Ltd', successor: null, hasTeam: true },
        { orgId: 'o-4', orgName: 'Asante Homes Ltd', successor: null, hasTeam: false },
      ],
    };
    await render(<DeleteAccountScreen view={{ status: 'confirm', deleting: false }} companies={companies} onDelete={() => {}} onBack={() => {}} />);

    expect(screen.getByText('Your companies')).toBeOnTheScreen();
    expect(screen.getByText('Kwame Nkansah becomes the owner of Darko Works Ltd, as the admin who joined first.')).toBeOnTheScreen();
    expect(screen.getByText('The admin who joined first becomes the owner of Mensah Joinery.')).toBeOnTheScreen();
    expect(
      screen.getByText('Annor Builders Ltd has no admin to take over. It will have no owner until someone on its team asks Kraphtsmen to name one.'),
    ).toBeOnTheScreen();
    expect(screen.getByText("Nobody else is on Asante Homes Ltd's team, so it will have no owner.")).toBeOnTheScreen();
  });

  it('shows nothing about companies to someone who owns none', async () => {
    await render(
      <DeleteAccountScreen view={{ status: 'confirm', deleting: false }} companies={{ status: 'ready', companies: [] }} onDelete={() => {}} onBack={() => {}} />,
    );

    expect(screen.queryByText('Your companies')).toBeNull();
  });

  it("says while it checks who takes over, and when it couldn't, with a way to try again, and still lets the person delete", async () => {
    const onRetry = jest.fn();
    const { rerender } = await render(
      <DeleteAccountScreen view={{ status: 'confirm', deleting: false }} companies={{ status: 'loading' }} onDelete={() => {}} onBack={() => {}} />,
    );
    expect(screen.getByText('Checking who takes over your companies…')).toBeOnTheScreen();

    await rerender(
      <DeleteAccountScreen view={{ status: 'confirm', deleting: false }} companies={{ status: 'failed', onRetry }} onDelete={() => {}} onBack={() => {}} />,
    );
    expect(screen.getByText("Who takes over your companies couldn't be checked.")).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('link', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Delete my account' })).toBeEnabled();
  });

  it('says when the deletion failed', async () => {
    await render(<DeleteAccountScreen view={{ status: 'confirm', deleting: false, error: "Your account couldn't be deleted. Try again." }} onBack={() => {}} />);

    expect(screen.getByRole('alert')).toHaveTextContent("Your account couldn't be deleted. Try again.");
  });
});
