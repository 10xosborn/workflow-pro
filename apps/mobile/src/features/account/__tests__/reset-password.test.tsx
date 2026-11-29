import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { AuthApiError } from '@supabase/supabase-js';
import { fireEvent, render, screen, userEvent, waitFor } from '@testing-library/react-native';

import ResetPasswordRoute from '@/app/(auth)/reset-password';

import { routeGuards } from '../account';
import { useSignInIntent } from '../sign-in-intent';

type Answer = Promise<{ error: unknown }>;
const mockVerifyOtp = jest.fn<(params: unknown) => Answer>();
const mockUpdateUser = jest.fn<(params: unknown) => Answer>();
const mockResetPasswordForEmail = jest.fn<(email: string) => Answer>();

jest.mock('@/lib/supabase', () => ({
  getSupabase: () => ({
    auth: {
      verifyOtp: (params: unknown) => mockVerifyOtp(params),
      updateUser: (params: unknown) => mockUpdateUser(params),
      resetPasswordForEmail: (email: string) => mockResetPasswordForEmail(email),
    },
  }),
}));
jest.mock('@/lib/use-online', () => ({ useOnline: () => true }));
jest.mock('expo-router', () => ({
  Redirect: () => null,
  useLocalSearchParams: () => ({ email: 'client.abroad@example.com' }),
  useRouter: () => ({ back: () => {}, canGoBack: () => true, replace: () => {} }),
}));

async function enterCodeAndPassword() {
  await fireEvent.changeText(screen.getByLabelText('Code from the email'), '482913');
  await fireEvent.changeText(screen.getByLabelText('New password'), 'blocks4321walls');
  await userEvent.setup().press(screen.getByRole('button', { name: 'Save new password' }));
}

describe('setting a new password with the emailed code', () => {
  beforeEach(() => {
    mockVerifyOtp.mockReset();
    mockUpdateUser.mockReset();
    mockResetPasswordForEmail.mockReset();
    useSignInIntent.setState({ resettingPassword: false });
  });

  // The code signs the person in before the password is saved. If the save then fails, the screen
  // must stay to say so, rather than the app moving on as if the new password were set.
  it('keeps the screen when the save fails after the code signed in, and saves again without a new code', async () => {
    mockVerifyOtp.mockResolvedValue({ error: null });
    mockUpdateUser.mockResolvedValueOnce({ error: new TypeError('Network request failed') }).mockResolvedValueOnce({ error: null });
    await render(<ResetPasswordRoute />);
    await enterCodeAndPassword();

    expect(await screen.findByText("Needs signal. Try again when you're online.")).toBeOnTheScreen();
    expect(useSignInIntent.getState().resettingPassword).toBe(true);

    await userEvent.setup().press(screen.getByRole('button', { name: 'Save new password' }));
    await waitFor(() => expect(useSignInIntent.getState().resettingPassword).toBe(false));
    expect(mockVerifyOtp).toHaveBeenCalledTimes(1);
    expect(mockUpdateUser).toHaveBeenCalledTimes(2);
  });

  it('says a wrong code is wrong, and holds nothing open', async () => {
    mockVerifyOtp.mockResolvedValue({ error: new AuthApiError('Token has expired or is invalid', 403, 'otp_expired') });
    await render(<ResetPasswordRoute />);
    await enterCodeAndPassword();

    expect(await screen.findByText("That code doesn't match, or it has run out. Check it, or send a new code.")).toBeOnTheScreen();
    expect(useSignInIntent.getState().resettingPassword).toBe(false);
    expect(mockUpdateUser).not.toHaveBeenCalled();
  });
});

describe('who sees which screens', () => {
  it('opens the sign-in screens when signed out, setup until it is done, then the app', () => {
    expect(routeGuards({ signedIn: false, ready: false, resettingPassword: false })).toEqual({ auth: true, onboarding: false, app: false });
    expect(routeGuards({ signedIn: true, ready: false, resettingPassword: false })).toEqual({ auth: false, onboarding: true, app: false });
    expect(routeGuards({ signedIn: true, ready: true, resettingPassword: false })).toEqual({ auth: false, onboarding: false, app: true });
  });

  it('keeps only the sign-in screens open while a new password is being saved', () => {
    expect(routeGuards({ signedIn: true, ready: true, resettingPassword: true })).toEqual({ auth: true, onboarding: false, app: false });
    expect(routeGuards({ signedIn: true, ready: false, resettingPassword: true })).toEqual({ auth: true, onboarding: false, app: false });
  });
});
