import { create } from 'zustand';

import type { AppRole } from './account';

// The role picked on the welcome screen, carried through sign-in so a new account gets it without
// asking twice. It lives only in memory: if the app restarts mid sign-in, setup asks again.
type SignInIntent = {
  role: AppRole | null;
  choose: (role: AppRole) => void;
  forget: () => void;
};

export const useSignInIntent = create<SignInIntent>((set) => ({
  role: null,
  choose: (role) => set({ role }),
  forget: () => set({ role: null }),
}));
