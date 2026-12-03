import { describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen, userEvent } from '@testing-library/react-native';

import { AccountScreen } from '../AccountScreen';
import { CodeScreen } from '../CodeScreen';
import { LegalScreen } from '../LegalScreen';
import { PhoneScreen } from '../PhoneScreen';
import { SetupScreen } from '../SetupScreen';
import { WelcomeScreen } from '../WelcomeScreen';

describe('WelcomeScreen', () => {
  it("can't go on until a role is picked", async () => {
    const onContinue = jest.fn();
    await render(<WelcomeScreen role={null} onChoose={() => {}} onContinue={onContinue} onSignIn={() => {}} />);

    await userEvent.setup().press(screen.getByRole('button', { name: 'Continue', disabled: true }));

    expect(onContinue).not.toHaveBeenCalled();
  });

  it('says which role the person goes on as', async () => {
    const onChoose = jest.fn();
    const onContinue = jest.fn();
    await render(<WelcomeScreen role="worker" onChoose={onChoose} onContinue={onContinue} onSignIn={() => {}} />);
    const user = userEvent.setup();

    // A choice is read with its detail line, so match the start of its name.
    await user.press(screen.getByRole('radio', { name: /^I run a project/, checked: false }));
    await user.press(screen.getByRole('button', { name: 'Continue as a worker' }));

    expect(onChoose).toHaveBeenCalledWith('employer');
    expect(onContinue).toHaveBeenCalledTimes(1);
  });

  it('lets someone with an account sign in without picking', async () => {
    const onSignIn = jest.fn();
    await render(<WelcomeScreen role={null} onChoose={() => {}} onContinue={() => {}} onSignIn={onSignIn} />);

    await userEvent.setup().press(screen.getByRole('link', { name: 'I already have an account' }));

    expect(onSignIn).toHaveBeenCalledTimes(1);
  });
});

describe('PhoneScreen', () => {
  it('sends the code from the slab and shows what is wrong with the number', async () => {
    const onSend = jest.fn();
    await render(
      <PhoneScreen phone="024 123 45" onChangePhone={() => {}} error="A Ghana mobile number has 10 digits, like 024 123 4567." sending={false} onSend={onSend} onBack={() => {}} />,
    );

    await userEvent.setup().press(screen.getByRole('button', { name: 'Send code' }));

    expect(onSend).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('alert')).toHaveTextContent('A Ghana mobile number has 10 digits, like 024 123 4567.');
  });

  it('says signal is needed, and sends nothing, while offline', async () => {
    const onSend = jest.fn();
    await render(<PhoneScreen phone="024 123 4567" onChangePhone={() => {}} sending={false} offline onSend={onSend} onBack={() => {}} />);

    await userEvent.setup().press(screen.getByRole('button', { name: "Needs signal. Try again when you're online.", disabled: true }));

    expect(onSend).not.toHaveBeenCalled();
    expect(screen.getByText("You're offline. Signing in needs signal.")).toBeOnTheScreen();
  });

  it('offers email only where email is allowed', async () => {
    await render(<PhoneScreen phone="" onChangePhone={() => {}} sending={false} onSend={() => {}} onBack={() => {}} />);

    expect(screen.queryByRole('link', { name: 'Use email instead' })).toBeNull();
  });
});

describe('CodeScreen', () => {
  const props = {
    sentTo: '024 123 4567',
    channel: 'sms' as const,
    onChangeCode: () => {},
    confirming: false,
    resending: false,
    onResend: () => {},
    onBack: () => {},
  };

  it('says where the code went, and confirms when the last digit is in', async () => {
    const onConfirm = jest.fn();
    await render(<CodeScreen {...props} code="48291" onConfirm={onConfirm} resendIn={30} />);

    await fireEvent.changeText(screen.getByLabelText('Code from the text'), '482913');

    expect(screen.getByText('We texted a 6-digit code to 024 123 4567.')).toBeOnTheScreen();
    expect(onConfirm).toHaveBeenCalledWith('482913');
  });

  it('counts down before another code may be sent, then offers one', async () => {
    const view = await render(<CodeScreen {...props} code="" onConfirm={() => {}} resendIn={42} />);
    expect(screen.getByText('You can ask for a new code in 42 seconds.')).toBeOnTheScreen();
    expect(screen.queryByRole('link', { name: 'Send a new code' })).toBeNull();

    const onResend = jest.fn();
    await view.rerender(<CodeScreen {...props} code="" onConfirm={() => {}} resendIn={0} onResend={onResend} />);
    await userEvent.setup().press(screen.getByRole('link', { name: 'Send a new code' }));

    expect(onResend).toHaveBeenCalledTimes(1);
  });

  it("can't be confirmed until the code is whole", async () => {
    await render(<CodeScreen {...props} code="482" onConfirm={() => {}} resendIn={0} />);

    expect(screen.getByRole('button', { name: 'Confirm code', disabled: true })).toBeOnTheScreen();
  });
});

describe('SetupScreen', () => {
  const none = { adult: false, terms: false, privacy: false };

  it('asks for every agreement before it goes on', async () => {
    const onTick = jest.fn();
    const onAgree = jest.fn();
    await render(<SetupScreen view={{ status: 'agreements', ticked: none, saving: false }} onTick={onTick} onAgree={onAgree} />);
    const user = userEvent.setup();

    await user.press(screen.getByRole('button', { name: 'Agree and continue', disabled: true }));
    await user.press(screen.getByRole('checkbox', { name: "I'm 18 or older" }));

    expect(onAgree).not.toHaveBeenCalled();
    expect(onTick).toHaveBeenCalledWith('adult');
  });

  it('goes on once all three are ticked, and opens each document to read', async () => {
    const onAgree = jest.fn();
    const onOpenDocument = jest.fn();
    await render(
      <SetupScreen
        view={{ status: 'agreements', ticked: { adult: true, terms: true, privacy: true }, saving: false }}
        onAgree={onAgree}
        onOpenDocument={onOpenDocument}
      />,
    );
    const user = userEvent.setup();

    await user.press(screen.getByRole('link', { name: 'Read the privacy notice' }));
    await user.press(screen.getByRole('button', { name: 'Agree and continue' }));

    expect(onOpenDocument).toHaveBeenCalledWith('privacy');
    expect(onAgree).toHaveBeenCalledTimes(1);
  });

  it('says why a role was refused', async () => {
    await render(
      <SetupScreen
        view={{ status: 'role', role: 'worker', saving: false, error: 'Workers sign in with a phone number. Sign out, then continue with your phone.' }}
        onSignOut={() => {}}
      />,
    );

    expect(screen.getByRole('alert')).toHaveTextContent('Workers sign in with a phone number. Sign out, then continue with your phone.');
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeOnTheScreen();
  });

  it('stops a suspended account, with a way to sign out', async () => {
    const onSignOut = jest.fn();
    await render(<SetupScreen view={{ status: 'blocked', reason: 'suspended' }} onSignOut={onSignOut} />);

    await userEvent.setup().press(screen.getByRole('button', { name: 'Sign out' }));

    expect(screen.getByText('This account is suspended. Contact Kraphtsmen.')).toBeOnTheScreen();
    expect(onSignOut).toHaveBeenCalledTimes(1);
  });

  it('says what went wrong while loading, with Try again', async () => {
    const onRetry = jest.fn();
    await render(<SetupScreen view={{ status: 'error', message: "Your account couldn't load." }} onRetry={onRetry} />);

    await userEvent.setup().press(screen.getByRole('button', { name: 'Try again' }));

    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});

describe('AccountScreen', () => {
  const ready = { status: 'ready' as const, signedInWith: '024 123 4567', switching: false, signingOut: false };

  it('says how the person uses the app and what they signed in with', async () => {
    await render(<AccountScreen view={{ ...ready, role: 'worker' }} />);

    expect(screen.getByText('You use Kraphtsmen as a worker.')).toBeOnTheScreen();
    expect(screen.getByText('Signed in with 024 123 4567')).toBeOnTheScreen();
  });

  it('switches to the other role and signs out', async () => {
    const onSwitchRole = jest.fn();
    const onSignOut = jest.fn();
    await render(<AccountScreen view={{ ...ready, role: 'worker' }} onSwitchRole={onSwitchRole} onSignOut={onSignOut} />);
    const user = userEvent.setup();

    await user.press(screen.getByRole('button', { name: 'Switch to employer' }));
    await user.press(screen.getByRole('button', { name: 'Sign out' }));

    expect(onSwitchRole).toHaveBeenCalledWith('employer');
    expect(onSignOut).toHaveBeenCalledTimes(1);
  });

  it("doesn't switch role while offline", async () => {
    await render(<AccountScreen view={{ ...ready, role: 'employer' }} offline onSwitchRole={() => {}} />);

    expect(screen.getByRole('button', { name: 'Switch to worker', disabled: true })).toBeOnTheScreen();
    expect(screen.getByText("You're offline. Switching role needs signal.")).toBeOnTheScreen();
  });

  // Combined slice 1: the employer's organisation on the Account tab.
  const card = { orgId: 'org-1', type: 'company' as const, name: 'Mensah Builders Ltd', verified: false, areaLabel: 'Kasoa, Central' };

  it('offers an employer without an organisation to set one up', async () => {
    const onSetUp = jest.fn();
    await render(<AccountScreen view={{ ...ready, role: 'employer' }} employer={{ status: 'none' }} onSetUpEmployer={onSetUp} />);
    await userEvent.setup().press(screen.getByRole('button', { name: 'Set up your employer profile' }));
    expect(onSetUp).toHaveBeenCalledTimes(1);
  });

  it("shows the owner the card, where verification stands, the profile to change and the documents", async () => {
    const onEdit = jest.fn();
    const onDocuments = jest.fn();
    await render(
      <AccountScreen
        view={{ ...ready, role: 'employer' }}
        employer={{ status: 'ready', card, type: 'company', role: 'owner', verification: 'pending' }}
        onEditEmployer={onEdit}
        onOpenEmployerDocuments={onDocuments}
      />,
    );
    expect(screen.getByText('Mensah Builders Ltd')).toBeOnTheScreen();
    expect(screen.getByTestId('account-employer-verification')).toHaveTextContent('Kraphtsmen is checking your documents.');
    const user = userEvent.setup();
    await user.press(screen.getByRole('link', { name: 'Change the profile' }));
    expect(onEdit).toHaveBeenCalledTimes(1);
    await user.press(screen.getByRole('link', { name: 'Documents and verification' }));
    expect(onDocuments).toHaveBeenCalledTimes(1);
  });

  it("doesn't offer a hiring manager the profile or the documents, and says nothing more once verified", async () => {
    await render(
      <AccountScreen
        view={{ ...ready, role: 'employer' }}
        employer={{ status: 'ready', card: { ...card, verified: true }, type: 'company', role: 'hiring_manager', verification: 'approved' }}
        onEditEmployer={() => {}}
        onOpenEmployerDocuments={() => {}}
      />,
    );
    expect(screen.getByText('Verified')).toBeOnTheScreen();
    expect(screen.queryByTestId('account-employer-verification')).toBeNull();
    expect(screen.queryByRole('link', { name: 'Change the profile' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Documents and verification' })).toBeNull();
  });

  // The next step gets a button while nothing is verified or one was refused (/design-review, FINDING-002).
  it('offers the documents as the next step until a check starts, and after one was refused', async () => {
    const onDocuments = jest.fn();
    const shown = (verification: 'unverified' | 'rejected') => (
      <AccountScreen
        view={{ ...ready, role: 'employer' }}
        employer={{ status: 'ready', card, type: 'company', role: 'owner', verification }}
        onOpenEmployerDocuments={onDocuments}
      />
    );
    const first = await render(shown('unverified'));
    expect(screen.getByTestId('account-employer-verification')).toHaveTextContent('Workers see the tick once Kraphtsmen has checked your documents.');
    await userEvent.setup().press(screen.getByRole('button', { name: 'Add your documents' }));
    expect(onDocuments).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('link', { name: 'Documents and verification' })).toBeNull();
    await first.unmount();
    await render(shown('rejected'));
    expect(screen.getByRole('button', { name: "See what wasn't accepted" })).toBeOnTheScreen();
  });

  it("offers Try again when the employer couldn't load", async () => {
    const onRetry = jest.fn();
    await render(<AccountScreen view={{ ...ready, role: 'employer' }} employer={{ status: 'error' }} onRetryEmployer={onRetry} />);
    await userEvent.setup().press(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});

describe('LegalScreen', () => {
  // The owner approved the privacy notice and the terms of use on 3 Dec 2026 (docs/DECISIONS.md), so
  // the draft mark went and the notice says where to write about personal data.
  it('shows the approved document, with no draft mark, and where to write about personal data', async () => {
    await render(<LegalScreen kind="privacy" onBack={() => {}} />);

    expect(screen.getByRole('heading', { name: 'Privacy notice' })).toBeOnTheScreen();
    expect(screen.queryByText("This is a draft for review. It isn't final yet.")).toBeNull();
    expect(screen.getByRole('heading', { name: 'How long we keep it' })).toBeOnTheScreen();
    expect(screen.getByText(/write to privacy@kraphtsmen\.com/)).toBeOnTheScreen();
  });
});
