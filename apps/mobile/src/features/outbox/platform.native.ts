// The outbox's phone pieces (PLAN.md section 12; P3 build sheet, step 5): commands kept in SQLite in
// the app's own database, photo files read and deleted in the app's own folder, the phone's uptime
// from expo-device (on Android it skips deep sleep, which the clock rules allow for), and the clock
// anchor kept in AsyncStorage. platform.ts gives the web QA build's stand-ins.
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Device from 'expo-device';
import { File } from 'expo-file-system';
import * as SQLite from 'expo-sqlite';

import type { AnchorStore } from './anchor';
import type { OutboxStore, QueuedCommand } from './outbox';
import type { PhoneClock } from './transport';

/** The commands, one row each, their fields as JSON: the outbox's logic reads and writes whole commands. */
export async function openOutboxStore(): Promise<OutboxStore> {
  const db = await SQLite.openDatabaseAsync('outbox.db');
  await db.execAsync('create table if not exists commands (id text primary key not null, body text not null)');
  return {
    all: async () => (await db.getAllAsync<{ body: string }>('select body from commands')).map((row) => JSON.parse(row.body) as QueuedCommand),
    put: async (command) => {
      await db.runAsync('insert into commands (id, body) values (?, ?) on conflict (id) do update set body = excluded.body', command.id, JSON.stringify(command));
    },
    remove: async (id) => {
      await db.runAsync('delete from commands where id = ?', id);
    },
  };
}

export const phoneClock: PhoneClock = {
  deviceNow: () => new Date(),
  uptimeMs: () => Device.getUptimeAsync(),
};

export const readPhotoFile = (uri: string): Promise<ArrayBuffer> => new File(uri).arrayBuffer();

export async function deletePhotoFile(uri: string): Promise<void> {
  const file = new File(uri);
  if (file.exists) file.delete();
}

export const anchorStore: AnchorStore = {
  read: () => AsyncStorage.getItem('workflowpro.clock_anchor'),
  write: (value) => AsyncStorage.setItem('workflowpro.clock_anchor', value),
};
