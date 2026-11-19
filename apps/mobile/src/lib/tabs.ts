import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';

import type { TabItem } from '@/components/TabBar';
import type { AppRole } from '@/features/account/account';

export type TabKey = 'projects' | 'account';

/**
 * The tabs that work so far, by role (DESIGN.md, Layout: two to five, never a dead one). An
 * employer has Projects and Account (P2); Hiring, Messages and Payments join with their slices.
 * A worker's tabs join with their contract screen (P2, step 4), so they have none yet.
 */
export function useRoleTabs(role: AppRole | null | undefined, active: TabKey): TabItem[] | undefined {
  const { t } = useTranslation();
  const router = useRouter();
  if (role !== 'employer') return undefined;
  return [
    { key: 'projects', label: t('tabs.projects'), icon: 'house', active: active === 'projects', onPress: () => router.replace('/projects') },
    { key: 'account', label: t('tabs.account'), icon: 'user-circle', active: active === 'account', onPress: () => router.replace('/account') },
  ];
}
