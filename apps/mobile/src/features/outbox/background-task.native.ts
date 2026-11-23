// The background pass's registration on the phone (PLAN.md section 12; D-NATIVE). The task is
// defined when this module loads, which the root layout makes happen at start, as expo-task-manager
// needs, also when Android wakes the app without a screen. It's registered on Android only, once
// someone is signed in, and unregistered on sign-out. background-task.ts is the web build's.
import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';

import { getSupabase } from '@/lib/supabase';

import { outboxTaskName, runInBackground } from './background';
import { openOutboxStore, phoneClock, readPhotoFile } from './platform';
import { supabaseOutboxClient } from './transport';

TaskManager.defineTask(outboxTaskName, async () => {
  try {
    await runInBackground(
      {
        openStore: openOutboxStore,
        client: () => supabaseOutboxClient(getSupabase()),
        clock: phoneClock,
        readFile: readPhotoFile,
        signedInUser: async () => (await getSupabase().auth.getSession()).data.session?.user.id ?? null,
      },
      Date.now(),
    );
    return BackgroundTask.BackgroundTaskResult.Success;
  } catch {
    return BackgroundTask.BackgroundTaskResult.Failed;
  }
});

/** The pass every 15 minutes or more, on Android, while someone is signed in. */
export async function startBackgroundSending(): Promise<void> {
  if (Platform.OS !== 'android') return;
  if (await TaskManager.isTaskRegisteredAsync(outboxTaskName)) return;
  await BackgroundTask.registerTaskAsync(outboxTaskName, { minimumInterval: 15 });
}

export async function stopBackgroundSending(): Promise<void> {
  if (Platform.OS !== 'android') return;
  if (await TaskManager.isTaskRegisteredAsync(outboxTaskName)) await BackgroundTask.unregisterTaskAsync(outboxTaskName);
}
