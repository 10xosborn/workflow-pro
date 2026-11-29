import type { Session } from '@supabase/supabase-js';
import { createContext, use, useEffect, useState, type ReactNode } from 'react';

import { getSupabase } from './supabase';

// Whether someone is signed in, for the route guards (P1 sign-in, step 2). `loading` lasts until
// supabase-js has read the stored session, and the splash stays up until then.
export type SessionState = { status: 'loading' } | { status: 'signed_out' } | { status: 'signed_in'; session: Session };

const SessionContext = createContext<SessionState | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SessionState>({ status: 'loading' });

  useEffect(() => {
    // INITIAL_SESSION comes first, with the stored session or none; sign-in, sign-out and token
    // refreshes follow. The callback only stores what it's given: awaiting another Supabase call
    // inside it can deadlock the client (Supabase's onAuthStateChange notes).
    const { data } = getSupabase().auth.onAuthStateChange((_event, session) => {
      setState(session ? { status: 'signed_in', session } : { status: 'signed_out' });
    });
    return () => data.subscription.unsubscribe();
  }, []);

  return <SessionContext value={state}>{children}</SessionContext>;
}

export function useSession(): SessionState {
  const state = use(SessionContext);
  if (state === null) throw new Error('useSession needs a SessionProvider above it');
  return state;
}
