import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';

import { encryptedSessionStorage, memorySessionStorage, secureKeyName } from '../session-storage';

jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

// SecureStore, in memory.
jest.mock('expo-secure-store', () => {
  const items = new Map<string, string>();
  return {
    AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 'AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY',
    getItemAsync: jest.fn(async (key: string) => items.get(key) ?? null),
    setItemAsync: jest.fn(async (key: string, value: string) => {
      items.set(key, value);
    }),
    deleteItemAsync: jest.fn(async (key: string) => {
      items.delete(key);
    }),
    clearForTest: () => items.clear(),
  };
});

// AES-GCM stand-in: each key has an id, a sealed value records the id of the key that sealed it,
// and opening it with any other key fails, as GCM's tag check does.
jest.mock('expo-crypto', () => {
  let made = 0;
  class FakeKey {
    id: string;
    constructor(id: string) {
      this.id = id;
    }
    static async generate() {
      made += 1;
      return new FakeKey(`key-${made}`);
    }
    static async import(text: string) {
      return new FakeKey(text);
    }
    async encoded() {
      return this.id;
    }
  }
  class FakeSealed {
    text: string;
    constructor(text: string) {
      this.text = text;
    }
    static fromCombined(text: string) {
      return new FakeSealed(text);
    }
    async combined() {
      return this.text;
    }
  }
  return {
    AESEncryptionKey: FakeKey,
    AESSealedData: FakeSealed,
    aesEncryptAsync: async (bytes: Uint8Array, key: FakeKey) => new FakeSealed(`${key.id}|${Array.from(bytes).join(',')}`),
    aesDecryptAsync: async (sealed: FakeSealed, key: FakeKey) => {
      const [id, data] = sealed.text.split('|');
      if (id !== key.id) throw new Error('The authentication tag did not match');
      return new Uint8Array(data.split(',').map(Number));
    },
  };
});

const storageKey = 'sb-127-auth-token';
const session = JSON.stringify({ access_token: 'token', user: { user_metadata: { name: 'Ɛsi Ɔwusu' } } });

beforeEach(async () => {
  await AsyncStorage.clear();
  (SecureStore as unknown as { clearForTest: () => void }).clearForTest();
  jest.clearAllMocks();
});

describe('the encrypted session store', () => {
  it('gives back what it stored, Twi letters included', async () => {
    await encryptedSessionStorage.setItem(storageKey, session);

    await expect(encryptedSessionStorage.getItem(storageKey)).resolves.toBe(session);
  });

  it('keeps only sealed text in AsyncStorage, and its key in SecureStore under a safe name', async () => {
    await encryptedSessionStorage.setItem(storageKey, session);

    const stored = await AsyncStorage.getItem(storageKey);
    expect(stored).not.toBeNull();
    expect(stored).not.toContain('access_token');
    expect(SecureStore.setItemAsync).toHaveBeenCalledWith('wfp.sb-127-auth-token', expect.any(String), {
      keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
    });
  });

  it('seals each write with a new key', async () => {
    await encryptedSessionStorage.setItem(storageKey, session);
    await encryptedSessionStorage.setItem(storageKey, session);

    const keys = jest.mocked(SecureStore.setItemAsync).mock.calls.map(([, value]) => value);
    expect(new Set(keys).size).toBe(2);
  });

  it('reads as no session when the sealed copy or its key is missing', async () => {
    await expect(encryptedSessionStorage.getItem(storageKey)).resolves.toBeNull();

    await encryptedSessionStorage.setItem(storageKey, session);
    await SecureStore.deleteItemAsync(secureKeyName(storageKey));
    await expect(encryptedSessionStorage.getItem(storageKey)).resolves.toBeNull();
  });

  it('reads as no session when a crash left a key from another write', async () => {
    await encryptedSessionStorage.setItem(storageKey, session);
    const keyFromFirstWrite = await SecureStore.getItemAsync(secureKeyName(storageKey));
    await encryptedSessionStorage.setItem(storageKey, session);
    await SecureStore.setItemAsync(secureKeyName(storageKey), keyFromFirstWrite as string);

    await expect(encryptedSessionStorage.getItem(storageKey)).resolves.toBeNull();
  });

  it('removes the sealed copy and its key together', async () => {
    await encryptedSessionStorage.setItem(storageKey, session);
    await encryptedSessionStorage.removeItem(storageKey);

    await expect(AsyncStorage.getItem(storageKey)).resolves.toBeNull();
    await expect(SecureStore.getItemAsync(secureKeyName(storageKey))).resolves.toBeNull();
  });

  it('turns characters SecureStore refuses into underscores', () => {
    expect(secureKeyName('sb-abc-auth-token-code-verifier')).toBe('wfp.sb-abc-auth-token-code-verifier');
    expect(secureKeyName('sb:abc/auth token')).toBe('wfp.sb_abc_auth_token');
  });
});

describe('the web build store', () => {
  it('keeps the session in memory only', async () => {
    const storage = memorySessionStorage();
    await storage.setItem(storageKey, session);
    await expect(storage.getItem(storageKey)).resolves.toBe(session);

    await storage.removeItem(storageKey);
    await expect(storage.getItem(storageKey)).resolves.toBeNull();
    await expect(memorySessionStorage().getItem(storageKey)).resolves.toBeNull();
  });
});
