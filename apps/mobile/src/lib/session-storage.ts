import AsyncStorage from '@react-native-async-storage/async-storage';
import { AESEncryptionKey, AESSealedData, aesDecryptAsync, aesEncryptAsync } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

// Where supabase-js keeps the session (PLAN.md section 13, Sessions). Supabase's Expo pattern: the
// session is encrypted into AsyncStorage under a key kept in expo-secure-store, because SecureStore
// holds only small values. Each write uses a fresh AES-256-GCM key, so no key encrypts twice, and
// GCM's tag makes a copy that was altered, or left half-written by a crash, read as no session
// rather than as garbage.
export type SessionStorage = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
};

// After the first unlock, so a background check-in can still read the session while the phone is
// locked; this device only, so a backup restored elsewhere doesn't carry it.
const secureOptions: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};

// SecureStore keys may hold only letters, digits, '.', '-' and '_'.
export function secureKeyName(storageKey: string): string {
  return `wfp.${storageKey.replace(/[^A-Za-z0-9._-]/g, '_')}`;
}

export const encryptedSessionStorage: SessionStorage = {
  async getItem(key) {
    const sealed = await AsyncStorage.getItem(key);
    if (sealed === null) return null;
    const keyText = await SecureStore.getItemAsync(secureKeyName(key), secureOptions);
    if (keyText === null) return null;
    try {
      const aesKey = await AESEncryptionKey.import(keyText, 'base64');
      const bytes = await aesDecryptAsync(AESSealedData.fromCombined(sealed), aesKey, { output: 'bytes' });
      return new TextDecoder().decode(bytes);
    } catch {
      return null;
    }
  },
  async setItem(key, value) {
    const aesKey = await AESEncryptionKey.generate();
    const sealed = await aesEncryptAsync(new TextEncoder().encode(value), aesKey);
    await SecureStore.setItemAsync(secureKeyName(key), await aesKey.encoded('base64'), secureOptions);
    await AsyncStorage.setItem(key, await sealed.combined('base64'));
  },
  async removeItem(key) {
    await AsyncStorage.removeItem(key);
    await SecureStore.deleteItemAsync(secureKeyName(key), secureOptions);
  },
};

// The web build is for QA only and never ships (PLAN.md section 14, Web QA build stubs). It has no
// SecureStore, so the session lives in memory and a reload signs you out.
export function memorySessionStorage(): SessionStorage {
  const items = new Map<string, string>();
  return {
    getItem: async (key) => items.get(key) ?? null,
    setItem: async (key, value) => {
      items.set(key, value);
    },
    removeItem: async (key) => {
      items.delete(key);
    },
  };
}
