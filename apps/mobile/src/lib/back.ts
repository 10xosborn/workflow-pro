import type { useRouter } from 'expo-router';

// Back to the screen before, or to the start when the screen was opened from a link.
export function goBack(router: ReturnType<typeof useRouter>): void {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}
