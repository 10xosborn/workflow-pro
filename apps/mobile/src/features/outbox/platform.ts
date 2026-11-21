// The web QA build's stand-ins for the outbox's phone pieces (PLAN.md section 14; SR-54; P3 build
// sheet, step 5): commands kept in memory for the page's life, uptime from performance.now(),
// photo files read from the blob links the file input gives, and the clock anchor in AsyncStorage,
// which keeps it in localStorage on the web. platform.native.ts is the phone's.
import AsyncStorage from '@react-native-async-storage/async-storage';

import type { AnchorStore } from './anchor';
import { memoryStore, type OutboxStore } from './outbox';
import type { PhoneClock } from './transport';

let store: OutboxStore | undefined;

export async function openOutboxStore(): Promise<OutboxStore> {
  store ??= memoryStore();
  return store;
}

export const phoneClock: PhoneClock = {
  deviceNow: () => new Date(),
  uptimeMs: async () => performance.now(),
};

export async function readPhotoFile(uri: string): Promise<ArrayBuffer> {
  const response = await fetch(uri);
  if (!response.ok) throw new Error('photo file unreadable');
  return response.arrayBuffer();
}

export async function deletePhotoFile(uri: string): Promise<void> {
  if (uri.startsWith('blob:')) URL.revokeObjectURL(uri);
}

export const anchorStore: AnchorStore = {
  read: () => AsyncStorage.getItem('workflowpro.clock_anchor'),
  write: (value) => AsyncStorage.setItem('workflowpro.clock_anchor', value),
};
