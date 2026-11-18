import { create } from 'zustand';

import type { AppRole } from './account';

// The role picked on the welcome screen, carried through sign-in so a new account gets it without
// asking twice. It lives only in memory: if the app restarts mid sign-in, setup asks again.
// It also remembers, until the next role pick, that this phone just deleted an account, so the
// welcome screen can say so; and, while a new password is being set, that the sign-in screens stay
// open after the emailed code signs the person in, until the password is saved (routeGuards).
type SignInIntent = {
  role: AppRole | null;
  accountDeleted: boolean;
  resettingPassword: boolean;
  choose: (role: AppRole) => void;
  forget: () => void;
  markDeleted: () => void;
  setResettingPassword: (resetting: boolean) => void;
};

export const useSignInIntent = create<SignInIntent>((set) => ({
  role: null,
  accountDeleted: false,
  resettingPassword: false,
  choose: (role) => set({ role, accountDeleted: false }),
  forget: () => set({ role: null }),
  markDeleted: () => set({ role: null, accountDeleted: true }),
  setResettingPassword: (resetting) => set({ resettingPassword: resetting }),
}));
