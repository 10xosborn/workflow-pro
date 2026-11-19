import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';

import type { TabItem } from '@/components/TabBar';
import type { AppRole } from '@/features/account/account';

export type TabKey = 'projects' | 'my-work' | 'account';

/**
 * The tabs that work so far, by role (DESIGN.md, Layout: two to five, never a dead one). An
 * employer has Projects and Account (P2); Hiring, Messages and Payments join with their slices. A
 * worker has My work and Account (P2, step 4); Jobs, Messages and Earnings join with theirs, and
 * the Profile tab with the worker's profile.
 */
export function useRoleTabs(role: AppRole | null | undefined, active: TabKey): TabItem[] | undefined {
  const { t } = useTranslation();
  const router = useRouter();
  const account: TabItem = { key: 'account', label: t('tabs.account'), icon: 'user-circle', active: active === 'account', onPress: () => router.replace('/account') };
  if (role === 'employer') {
    return [{ key: 'projects', label: t('tabs.projects'), icon: 'house', active: active === 'projects', onPress: () => router.replace('/projects') }, account];
  }
  if (role === 'worker') {
    return [{ key: 'my-work', label: t('tabs.myWork'), icon: 'hard-hat', active: active === 'my-work', onPress: () => router.replace('/work') }, account];
  }
  return undefined;
}
