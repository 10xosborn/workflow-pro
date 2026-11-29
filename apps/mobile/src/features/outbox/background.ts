// The outbox in the background on Android (PLAN.md section 12; D-NATIVE, approved 1 Nov 2026):
// expo-background-task wakes the app no more often than every 15 minutes, and only with a connection,
// to send check-ins and check-outs under the account signed in on the phone. Photos send only with
// the app open, so a worker with photos waiting is told to open the app (section 12). This is the
// pass itself, with the phone's pieces passed in; background-task.native.ts registers it.
import { runOutbox, type OutboxStore } from './outbox';
import { outboxTransport, type OutboxClient, type PhoneClock } from './transport';

export const outboxTaskName = 'workflowpro-outbox';

export type BackgroundDeps = {
  openStore: () => Promise<OutboxStore>;
  client: () => OutboxClient;
  clock: PhoneClock;
  readFile: (uri: string) => Promise<ArrayBuffer>;
  /** The account signed in on the phone now, or null when nobody is. */
  signedInUser: () => Promise<string | null>;
};

/** One background pass: what it sent, or nothing when nobody's signed in or nothing was due. */
export async function runInBackground(deps: BackgroundDeps, now: number): Promise<{ sent: number }> {
  const userId = await deps.signedInUser();
  if (userId === null) return { sent: 0 };
  const store = await deps.openStore();
  const report = await runOutbox(store, outboxTransport(deps.client(), deps.clock, deps.readFile), userId, now, {
    photos: false,
    // Stops at its next step if the account signs out meanwhile.
    stillValid: async () => (await deps.signedInUser().catch(() => null)) === userId,
  });
  return { sent: report.sent };
}
