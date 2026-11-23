import { describe, expect, it } from '@jest/globals';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient } from '@tanstack/react-query';
import { persistQueryClientRestore, persistQueryClientSave } from '@tanstack/react-query-persist-client';

import { clearReadCache, readCacheOptions } from '../read-cache';
import { isKeptRead, keptData, readCacheMaxAgeMs } from '../read-cache-policy';

const account = {
  profile: { id: 'worker-1', status: 'active', active_role: 'worker', phone_e164: '+233241234567', email: null, age_confirmed_at: '2026-11-01T09:00:00Z' },
  agreed: { terms: true, privacy: true },
};

describe('the read cache', () => {
  it('keeps the reads the app opens on, and only what loaded', () => {
    const query = (key: string, status: 'success' | 'error' | 'pending' = 'success') => ({ queryKey: [key, 'x'], state: { status } });
    expect(['account', 'my-work', 'contract-overview', 'projects', 'project'].every((key) => isKeptRead(query(key)))).toBe(true);
    expect(isKeptRead(query('contract-overview', 'error'))).toBe(false);
    expect(isKeptRead(query('places'))).toBe(false);
    expect(isKeptRead(query('consents'))).toBe(false);
  });

  it("keeps the account without the person's phone number or email (SR-60)", () => {
    expect(keptData(account)).toEqual({ ...account, profile: { ...account.profile, phone_e164: null, email: null } });
    const overview = { contract: { id: 'contract-1' }, check_in: null };
    expect(keptData(overview)).toBe(overview);
  });

  it('brings the kept reads back on the next start, and lets go of them on sign-out', async () => {
    // An endless cache time schedules no clean-up timer, so nothing is left running after the test.
    const before = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
    before.setQueryData(['account', 'worker-1'], account);
    before.setQueryData(['contract-overview', 'contract-1'], { contract: { id: 'contract-1' } });
    before.setQueryData(['places', 'kasoa'], [{ id: 'kasoa' }]);
    const { persister, buster, dehydrateOptions } = readCacheOptions;
    await persistQueryClientSave({ queryClient: before, persister, buster, dehydrateOptions });

    const after = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
    await persistQueryClientRestore({ queryClient: after, persister, buster, maxAge: readCacheMaxAgeMs });
    expect(after.getQueryData(['contract-overview', 'contract-1'])).toEqual({ contract: { id: 'contract-1' } });
    expect(after.getQueryData(['account', 'worker-1'])).toMatchObject({ profile: { phone_e164: null, active_role: 'worker' } });
    expect(after.getQueryData(['places', 'kasoa'])).toBeUndefined();

    await clearReadCache();
    expect(await AsyncStorage.getItem('workflowpro.read_cache')).toBeNull();
  });
});
