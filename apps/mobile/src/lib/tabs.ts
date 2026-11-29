import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';

import type { TabItem } from '@/components/TabBar';
import type { AppRole } from '@/features/account/account';

export type TabKey = 'projects' | 'my-work' | 'profile' | 'account';

/**
 * The tabs that work so far, by role (DESIGN.md, Layout: two to five, never a dead one). An
 * employer has Projects and Account (P2); Hiring, Messages and Payments join with their slices. A
 * worker has My work and Profile (slice 1.2): DESIGN.md's worker tabs have no Account, so account
 * and settings open from the Profile tab, which stays lit on them. Jobs, Messages and Earnings join
 * with their slices.
 */
export function useRoleTabs(role: AppRole | null | undefined, active: TabKey): TabItem[] | undefined {
  const { t } = useTranslation();
  const router = useRouter();
  if (role === 'employer') {
    return [
      { key: 'projects', label: t('tabs.projects'), icon: 'house', active: active === 'projects', onPress: () => router.replace('/projects') },
      { key: 'account', label: t('tabs.account'), icon: 'user-circle', active: active === 'account', onPress: () => router.replace('/account') },
    ];
  }
  if (role === 'worker') {
    return [
      { key: 'my-work', label: t('tabs.myWork'), icon: 'hard-hat', active: active === 'my-work', onPress: () => router.replace('/work') },
      // Account opens on top of the Profile tab, so the tab goes back to that Profile rather than
      // stacking another; with none beneath (from My work), it replaces as the other tabs do.
      { key: 'profile', label: t('tabs.profile'), icon: 'user-circle', active: active === 'profile' || active === 'account', onPress: () => router.dismissTo('/profile') },
    ];
  }
  return undefined;
}
