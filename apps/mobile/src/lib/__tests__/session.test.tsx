import { describe, expect, it, jest } from '@jest/globals';
import type { Session } from '@supabase/supabase-js';
import { act, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { SessionProvider, useSession } from '../session';

type Listener = (event: string, session: Session | null) => void;

// A client whose auth events the test sends by hand.
const mockAuth = { listeners: [] as Listener[], unsubscribe: jest.fn() };
jest.mock('../supabase', () => ({
  getSupabase: () => ({
    auth: {
      onAuthStateChange: (listener: Listener) => {
        mockAuth.listeners.push(listener);
        return { data: { subscription: { unsubscribe: mockAuth.unsubscribe } } };
      },
    },
  }),
}));

function Status() {
  const state = useSession();
  return <Text>{state.status === 'signed_in' ? `signed in as ${state.session.user.id}` : state.status}</Text>;
}

const session = { access_token: 'token', user: { id: 'user-1' } } as unknown as Session;

describe('the session', () => {
  it('is loading until supabase-js has read the stored session, then follows sign-in and sign-out', async () => {
    await render(
      <SessionProvider>
        <Status />
      </SessionProvider>,
    );
    expect(screen.getByText('loading')).toBeOnTheScreen();

    const send = mockAuth.listeners.at(-1) as Listener;
    await act(async () => send('INITIAL_SESSION', null));
    expect(screen.getByText('signed_out')).toBeOnTheScreen();

    await act(async () => send('SIGNED_IN', session));
    expect(screen.getByText('signed in as user-1')).toBeOnTheScreen();

    await act(async () => send('SIGNED_OUT', null));
    expect(screen.getByText('signed_out')).toBeOnTheScreen();
  });

  it('stops listening when it goes away', async () => {
    const view = await render(
      <SessionProvider>
        <Status />
      </SessionProvider>,
    );
    await view.unmount();

    expect(mockAuth.unsubscribe).toHaveBeenCalled();
  });

  it('needs its provider', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    await expect(render(<Status />)).rejects.toThrow('useSession needs a SessionProvider above it');
  });
});
