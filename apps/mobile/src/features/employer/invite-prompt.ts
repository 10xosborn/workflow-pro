import { useRouter } from 'expo-router';
import { useEffect } from 'react';
import { create } from 'zustand';

import { useMyInvites } from './queries';

// Whose waiting invites have been shown in this run of the app, so the prompt comes once after
// sign-in, not on every screen (combined slice 1, step 5). Account keeps a way back to them.
const usePromptStore = create<{ shownFor: string | null; markShown: (userId: string) => void }>((set) => ({
  shownFor: null,
  markShown: (userId) => set({ shownFor: userId }),
}));

/** Opens the invites screen once when the signed-in person has invites to a team waiting. */
export function useInvitePrompt(userId: string) {
  const router = useRouter();
  const invites = useMyInvites(userId);
  const shownFor = usePromptStore((state) => state.shownFor);
  const markShown = usePromptStore((state) => state.markShown);
  const waiting = invites.data?.length ?? 0;
  useEffect(() => {
    if (shownFor === userId || waiting === 0) return;
    markShown(userId);
    router.push('/invites');
  }, [shownFor, userId, waiting, markShown, router]);
}
