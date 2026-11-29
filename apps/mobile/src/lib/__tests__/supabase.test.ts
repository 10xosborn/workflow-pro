import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { AppStateStatus } from 'react-native';

type Supabase = typeof import('../supabase');
type PublicEnv = typeof import('../public-env');

const mockClient = { auth: { startAutoRefresh: jest.fn(), stopAutoRefresh: jest.fn() } };
const mockCreateClient = jest.fn((..._args: unknown[]) => mockClient);

jest.mock('@supabase/supabase-js', () => ({ createClient: (...args: unknown[]) => mockCreateClient(...args) }));
jest.mock('../session-storage', () => ({
  encryptedSessionStorage: { kind: 'encrypted' },
  memorySessionStorage: () => ({ kind: 'memory' }),
}));

// Loads a fresh copy of the client module, with the settings the test gives, and keeps the
// AppState listener it adds.
function load(env: ReturnType<PublicEnv['readPublicEnv']>) {
  let appStateListener: ((state: AppStateStatus) => void) | undefined;
  let module: Supabase | undefined;
  jest.isolateModules(() => {
    jest.doMock('../public-env', () => ({ readPublicEnv: () => env }));
    const { AppState } = require('react-native') as typeof import('react-native');
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
      appStateListener = listener as (state: AppStateStatus) => void;
      return { remove: () => {} };
    });
    module = require('../supabase') as Supabase;
  });
  return { getSupabase: (module as Supabase).getSupabase, appState: (state: AppStateStatus) => appStateListener?.(state) };
}

const settings = { supabaseUrl: 'http://127.0.0.1:54321', supabasePublishableKey: 'sb_publishable_localTestKey_0123' };

beforeEach(() => {
  jest.clearAllMocks();
});

describe('the Supabase client', () => {
  it('names the missing settings and how to fix them, and makes no client', () => {
    const { getSupabase } = load({ ok: false, problems: ['EXPO_PUBLIC_SUPABASE_URL is missing'] });

    expect(() => getSupabase()).toThrow('error[public_env_invalid]: EXPO_PUBLIC_SUPABASE_URL is missing');
    expect(mockCreateClient).not.toHaveBeenCalled();
  });

  it('is made once, keeping the session in the encrypted store and reading no session from a URL', () => {
    const { getSupabase } = load({ ok: true, env: settings });

    expect(getSupabase()).toBe(getSupabase());
    expect(mockCreateClient).toHaveBeenCalledTimes(1);
    expect(mockCreateClient).toHaveBeenCalledWith('http://127.0.0.1:54321', 'sb_publishable_localTestKey_0123', {
      auth: {
        storage: { kind: 'encrypted' },
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
        flowType: 'pkce',
      },
    });
  });

  it('refreshes the token only while the app is in front', () => {
    const { getSupabase, appState } = load({ ok: true, env: settings });
    getSupabase();

    appState('background');
    expect(mockClient.auth.stopAutoRefresh).toHaveBeenCalledTimes(1);
    appState('active');
    expect(mockClient.auth.startAutoRefresh).toHaveBeenCalledTimes(1);
  });
});
