// The outbox (PLAN.md section 12; ENG-15; SR-9; P3 build sheet, step 5): check-ins, check-outs and
// photos saved on the phone and sent when there's signal. This is its logic, with the store and the
// network passed in: expo-sqlite keeps the commands on a phone, and the tests keep them in memory.
//
// - Ordered only where one needs another: a check-in before its photos and its check-out, and each
//   contract's check-ins and check-outs in the order they were saved, since the server refuses a
//   check-in while another on its contract is open.
// - Small commands go first, and photos have a lane of their own, so a large photo retrying on a
//   weak signal never holds a check-in back; nor does one contract's command hold another's back.
// - A command whose answer never arrived is sent again with the same id, and the server answers with
//   its stored row (section 3). A photo whose upload landed meets Storage's "already exists" next
//   time, which counts as uploaded.
// - Each command belongs to the account it was made under and is sent only under that account.
// - A refused command, and one unsent after 14 days, moves to the "Not accepted" list with its file
//   until the worker sends it again or dismisses it; nothing disappears silently.
import { isRefusalCode } from '@workflow-pro/shared';

export type CommandKind = 'check_in' | 'check_out' | 'photo';

/** Where a photo has got to: begun on the server, its file uploaded, then completed. */
export type PhotoStage = 'begin' | 'upload' | 'complete';

export type NotAcceptedReason =
  /** The server refused it, with its refusal code (packages/shared refusals.ts). */
  | { kind: 'refused'; code: string }
  /** Still unsent 14 days after it was saved. */
  | { kind: 'expired' }
  /** The command it needs, such as its check-in, wasn't accepted. */
  | { kind: 'needs'; id: string }
  /** A photo whose file has gone from the phone, so nothing can send it. */
  | { kind: 'file_missing' };

export type QueuedCommand = {
  /** The id the server keys it by: the check-in's or the photo's own id, or a check-out's command id. */
  id: string;
  /** The account it was made under. */
  userId: string;
  kind: CommandKind;
  /** The phone's clock when it was captured, in ms. */
  createdAt: number;
  /**
   * Its place in the order commands were saved, in ms: never before one saved earlier, whatever the
   * phone's clock says. Commands saved before 24 Nov 2026 have none and go by `createdAt`.
   */
  seq?: number;
  /** The contract it's for. Commands saved before 24 Nov 2026 may have none. */
  contractId?: string;
  /** When it moves to "Not accepted" if still unsent. */
  expiresAt: number;
  /** The command's arguments, as the server's function takes them. */
  args: Record<string, unknown>;
  /** The command this one needs first: a photo's or a check-out's check-in. */
  needs: string | null;
  /** A photo's file in the app's own folder, kept until its upload is confirmed. */
  file?: string;
  /** A photo's storage path, which begin_photo gives. */
  path?: string;
  stage?: PhotoStage;
  /** Tries that failed, across a photo's steps, so the wait between tries keeps growing. */
  attempts: number;
  nextAttemptAt: number;
  notAccepted?: { reason: NotAcceptedReason; at: number };
};

/** What one call to the server came to. */
export type SendResult =
  | { ok: true; path?: string }
  /** No signal, a timeout, a server error, or a refusal the next try can get past: try again later. */
  | { ok: false; retry: true; code?: string }
  /** The server refused it, with its code, or the phone can't send it (`photoFileMissing`). */
  | { ok: false; retry: false; code: string };

/** The answer for a photo whose file can't be read from the phone: nothing can send it. */
export const photoFileMissing = 'photo_file_missing';

/**
 * The calls the outbox makes, as the signed-in account. Each adds what changes with every try: the
 * phone's clock and uptime at upload (section 9.2).
 */
export type Transport = {
  checkIn(args: Record<string, unknown>): Promise<SendResult>;
  checkOut(args: Record<string, unknown>): Promise<SendResult>;
  /** Answers with the photo's storage path. */
  beginPhoto(args: Record<string, unknown>): Promise<SendResult>;
  /** `alreadyExists` when Storage already holds a file at that path. */
  uploadPhoto(path: string, file: string): Promise<SendResult | { ok: true; alreadyExists: true }>;
  completePhoto(args: Record<string, unknown>): Promise<SendResult>;
};

export type OutboxStore = {
  all(): Promise<QueuedCommand[]>;
  put(command: QueuedCommand): Promise<void>;
  remove(id: string): Promise<void>;
};

export const keepUnsentMs = 14 * 24 * 60 * 60 * 1000;
const firstBackoffMs = 5_000;
const longestBackoffMs = 15 * 60 * 1000;

/** How long to wait before the next try: 5 seconds, doubling each time, at most 15 minutes. */
export function backoffMs(attempts: number): number {
  return Math.min(longestBackoffMs, firstBackoffMs * 2 ** Math.max(0, attempts - 1));
}

// Refusals that a later try can get past: the account signed back in, or the photo's file uploaded.
const retryableCodes = new Set(['not_signed_in', 'photo_object_missing']);
// Postgres's deadlock and serialisation failures, which a second try wins (section 3).
const retryableSqlStates = new Set(['40P01', '40001']);

/** A server answer as the outbox acts on it: its refusals by code, anything else tried again. */
export function sendResultOf(error: { code?: string | null } | null | undefined): SendResult {
  if (!error) return { ok: true };
  const code = error.code ?? '';
  if (retryableSqlStates.has(code) || retryableCodes.has(code)) return { ok: false, retry: true, code };
  if (isRefusalCode(code)) return { ok: false, retry: false, code };
  return { ok: false, retry: true };
}

export type NewCommand = Pick<QueuedCommand, 'id' | 'userId' | 'kind' | 'createdAt' | 'args' | 'needs' | 'file'> & { contractId: string };

const orderOf = (command: QueuedCommand) => command.seq ?? command.createdAt;
const bySendOrder = (a: QueuedCommand, b: QueuedCommand) => orderOf(a) - orderOf(b);

/** Saves a command on the phone, to send when there's signal. Saving one already saved keeps the first. */
export async function enqueue(store: OutboxStore, command: NewCommand, now: number): Promise<void> {
  const saved = await store.all();
  if (saved.some((existing) => existing.id === command.id)) return;
  // After everything saved before it, even when the phone's clock has been moved back.
  const latest = saved.reduce((most, existing) => Math.max(most, orderOf(existing)), Number.NEGATIVE_INFINITY);
  await store.put({
    ...command,
    seq: Math.max(now, latest + 1),
    expiresAt: now + keepUnsentMs,
    stage: command.kind === 'photo' ? 'begin' : undefined,
    attempts: 0,
    nextAttemptAt: now,
  });
}

const waiting = (command: QueuedCommand) => command.notAccepted === undefined;

/** The account's commands still to send ("Saved on your phone"), oldest first. */
export function waitingFor(commands: readonly QueuedCommand[], userId: string): QueuedCommand[] {
  return commands.filter((command) => command.userId === userId && waiting(command)).sort((a, b) => a.createdAt - b.createdAt);
}

/** The account's "Not accepted" list, oldest first. */
export function notAcceptedFor(commands: readonly QueuedCommand[], userId: string): QueuedCommand[] {
  return commands.filter((command) => command.userId === userId && !waiting(command)).sort((a, b) => a.createdAt - b.createdAt);
}

/** Moves a command to "Not accepted", with every waiting command that needs it. */
async function moveToNotAccepted(store: OutboxStore, command: QueuedCommand, reason: NotAcceptedReason, now: number): Promise<void> {
  await store.put({ ...command, notAccepted: { reason, at: now } });
  for (const dependent of (await store.all()).filter((saved) => saved.needs === command.id && waiting(saved))) {
    await moveToNotAccepted(store, dependent, { kind: 'needs', id: command.id }, now);
  }
}

/**
 * Whether a command's turn has come: its retry time has passed, or the connection has just come
 * back (`retryNow`), and what it needs is sent.
 */
function ready(command: QueuedCommand, commands: readonly QueuedCommand[], now: number, retryNow: boolean): boolean {
  // No wait is longer than 15 minutes: a retry time further off means the phone's clock went back.
  const due = command.nextAttemptAt <= now || command.nextAttemptAt - now > longestBackoffMs;
  if (!waiting(command) || (!retryNow && !due)) return false;
  // A command it needs that isn't saved here was sent already, or was never queued.
  return command.needs === null || !commands.some((saved) => saved.id === command.needs);
}

/** The contract a check-in or check-out is for, from what it was saved with. */
function contractOf(command: QueuedCommand, commands: readonly QueuedCommand[]): string {
  if (command.contractId !== undefined) return command.contractId;
  if (typeof command.args.p_contract_id === 'string') return command.args.p_contract_id;
  const needed = command.needs === null ? undefined : commands.find((saved) => saved.id === command.needs);
  if (needed !== undefined && needed.needs === null) return contractOf(needed, commands);
  // Saved before commands carried their contract, with its check-in already sent: kept to itself.
  return `unknown:${command.needs ?? command.id}`;
}

const checkInLane: readonly CommandKind[] = ['check_in', 'check_out'];
const photoLane: readonly CommandKind[] = ['photo'];

/**
 * A lane's next command whose turn has come. Photos don't depend on one another, so any ready one
 * goes. Each contract's check-ins and check-outs go strictly in the order they were saved: a later
 * check-in sent ahead of an earlier check-out still waiting to retry would be refused as a check-in
 * already open. A command never waits for one that is waiting for it.
 */
function nextIn(lane: readonly CommandKind[], commands: readonly QueuedCommand[], userId: string, now: number, retryNow: boolean, tried: ReadonlySet<string>): QueuedCommand | undefined {
  const queue = waitingFor(commands, userId)
    .filter((command) => lane.includes(command.kind))
    .sort(bySendOrder);
  return queue.find((command, index) => {
    if (tried.has(command.id) || !ready(command, commands, now, retryNow)) return false;
    if (command.kind === 'photo') return true;
    const contract = contractOf(command, commands);
    return !queue.slice(0, index).some((earlier) => earlier.needs !== command.id && contractOf(earlier, commands) === contract);
  });
}

async function retryLater(store: OutboxStore, command: QueuedCommand, now: number, changes: Partial<QueuedCommand> = {}): Promise<void> {
  const attempts = command.attempts + 1;
  await store.put({ ...command, ...changes, attempts, nextAttemptAt: now + backoffMs(attempts) });
}

/** Lets go of a photo's file on the phone; a file already gone is no loss. */
export type DeleteFile = (file: string) => Promise<void>;

async function sendCommand(store: OutboxStore, transport: Transport, command: QueuedCommand, now: number): Promise<void> {
  const result = await (command.kind === 'check_in' ? transport.checkIn(command.args) : transport.checkOut(command.args));
  if (result.ok) await store.remove(command.id);
  else if (result.retry) await retryLater(store, command, now);
  else await moveToNotAccepted(store, command, { kind: 'refused', code: result.code }, now);
}

/**
 * One photo's next steps in this pass: begin it, upload its file, complete it, as far as each
 * succeeds. Once completed, the server has the photo, so its file on the phone goes. Its failed tries
 * count across the steps, so one sent back to begin again waits longer each time.
 */
async function sendPhoto(store: OutboxStore, transport: Transport, start: QueuedCommand, now: number, deleteFile?: DeleteFile): Promise<void> {
  let command = start;
  for (;;) {
    if (command.stage === 'begin') {
      const result = await transport.beginPhoto(command.args);
      if (!result.ok) return result.retry ? retryLater(store, command, now) : moveToNotAccepted(store, command, { kind: 'refused', code: result.code }, now);
      command = { ...command, stage: 'upload', path: result.path ?? command.path };
      await store.put(command);
    } else if (command.stage === 'upload') {
      if (command.file === undefined) return moveToNotAccepted(store, command, { kind: 'file_missing' }, now);
      if (command.path === undefined) return retryLater(store, command, now, { stage: 'begin' });
      const result = await transport.uploadPhoto(command.path, command.file);
      if (!result.ok) {
        if (result.retry) return retryLater(store, command, now);
        if (result.code === photoFileMissing) return moveToNotAccepted(store, command, { kind: 'file_missing' }, now);
        // The server let the photo go (14 days pending): it begins again, with the same id.
        if (result.code === 'photo_missing') return retryLater(store, command, now, { stage: 'begin' });
        return moveToNotAccepted(store, command, { kind: 'refused', code: result.code }, now);
      }
      command = { ...command, stage: 'complete' };
      await store.put(command);
    } else {
      const result = await transport.completePhoto(command.args);
      if (!result.ok) {
        if (!result.retry && result.code === 'photo_missing') return retryLater(store, command, now, { stage: 'begin' });
        if (!result.retry) return moveToNotAccepted(store, command, { kind: 'refused', code: result.code }, now);
        // Storage hasn't the file after all: upload it again. Any other failure tries completing again.
        return retryLater(store, command, now, result.code === 'photo_object_missing' ? { stage: 'upload' } : {});
      }
      await store.remove(command.id);
      if (command.file !== undefined && deleteFile) await deleteFile(command.file).catch(() => {});
      return;
    }
  }
}

/**
 * Commands past their 14 days move to "Not accepted", and so does any still waiting on a command
 * there, which could never go and would hold its contract's later ones back.
 */
async function settle(store: OutboxStore, userId: string, now: number): Promise<void> {
  for (const command of waitingFor(await store.all(), userId)) {
    if (command.expiresAt <= now) await moveToNotAccepted(store, command, { kind: 'expired' }, now);
  }
  for (const { id } of waitingFor(await store.all(), userId)) {
    const commands = await store.all();
    const command = commands.find((saved) => saved.id === id);
    if (command === undefined || !waiting(command) || command.needs === null) continue;
    const needed = commands.find((saved) => saved.id === command.needs);
    if (needed !== undefined && !waiting(needed)) {
      await moveToNotAccepted(store, command, { kind: 'needs', id: needed.id }, now);
    }
  }
}

/** A pass told to stop by `stillValid`: it ends at once and changes nothing more. */
class PassStopped extends Error {}

/** The store and the calls, each asking `stillValid` first, so a pass stops at its next step. */
function guarded(store: OutboxStore, transport: Transport, stillValid: RunOptions['stillValid']): { store: OutboxStore; transport: Transport } {
  if (stillValid === undefined) return { store, transport };
  const check = async () => {
    if (!(await stillValid())) throw new PassStopped('the outbox pass was stopped');
  };
  return {
    store: {
      all: () => store.all(),
      put: async (command) => {
        await check();
        await store.put(command);
      },
      remove: async (id) => {
        await check();
        await store.remove(id);
      },
    },
    transport: {
      checkIn: async (args) => {
        await check();
        return transport.checkIn(args);
      },
      checkOut: async (args) => {
        await check();
        return transport.checkOut(args);
      },
      beginPhoto: async (args) => {
        await check();
        return transport.beginPhoto(args);
      },
      uploadPhoto: async (path, file) => {
        await check();
        return transport.uploadPhoto(path, file);
      },
      completePhoto: async (args) => {
        await check();
        return transport.completePhoto(args);
      },
    },
  };
}

export type RunReport = { sent: number; waiting: number; notAccepted: number };

export type RunOptions = {
  /** Lets go of a photo's file once the server has the photo. */
  deleteFile?: DeleteFile;
  /** False in the background, where only check-ins and check-outs send (section 12). */
  photos?: boolean;
  /** The connection has just come back: tries made without one don't keep commands waiting. */
  retryNow?: boolean;
  /**
   * Whether the pass may go on: false once the account has signed out, the session is another
   * account's, or its commands are being removed. Asked before each call and each change.
   */
  stillValid?: () => boolean | Promise<boolean>;
};

/**
 * One pass over the account's outbox: commands past their 14 days move to "Not accepted", then the
 * check-ins and check-outs whose turn has come are sent, then the photos, one at a time. Other
 * accounts' commands on the phone are left alone. A pass that's stopped leaves each command as its
 * last change left it; sent again with the same id, the server answers as before.
 */
export async function runOutbox(
  givenStore: OutboxStore,
  givenTransport: Transport,
  userId: string,
  now: number,
  { deleteFile, photos = true, retryNow = false, stillValid }: RunOptions = {},
): Promise<RunReport> {
  const { store, transport } = guarded(givenStore, givenTransport, stillValid);
  let sent = 0;
  try {
    await settle(store, userId, now);
    // Each command is tried at most once a pass, so one that fails isn't tried again at once.
    const tried = new Set<string>();
    for (const lane of photos ? [checkInLane, photoLane] : [checkInLane]) {
      // Taken one at a time, so a check-in sent now lets its check-out go in the same pass.
      for (;;) {
        const next = nextIn(lane, await store.all(), userId, now, retryNow, tried);
        if (next === undefined) break;
        tried.add(next.id);
        if (next.kind === 'photo') await sendPhoto(store, transport, next, now, deleteFile);
        else await sendCommand(store, transport, next, now);
        if (!(await store.all()).some((saved) => saved.id === next.id)) sent += 1;
      }
    }
  } catch (error) {
    if (!(error instanceof PassStopped)) throw error;
  }

  const after = await givenStore.all();
  return { sent, waiting: waitingFor(after, userId).length, notAccepted: notAcceptedFor(after, userId).length };
}

/**
 * "Send again" from the "Not accepted" list: the command goes back to waiting, with 14 more days,
 * and so do the commands that were moved for it. One moved for the command it needs sends that one
 * again too, since it can't go without it. The server judges each like any late capture.
 */
export async function sendAgain(store: OutboxStore, id: string, now: number): Promise<void> {
  const commands = await store.all();
  const command = commands.find((saved) => saved.id === id);
  if (command === undefined || waiting(command)) return;
  const reason = command.notAccepted?.reason;
  if (reason?.kind === 'needs') {
    const needed = commands.find((saved) => saved.id === reason.id);
    if (needed !== undefined && !waiting(needed)) return sendAgain(store, needed.id, now);
  }
  // A photo starts again from the beginning: the server may have let it go in the meantime.
  await store.put({
    ...command,
    notAccepted: undefined,
    attempts: 0,
    nextAttemptAt: now,
    expiresAt: now + keepUnsentMs,
    ...(command.kind === 'photo' ? { stage: 'begin' as const } : {}),
  });
  for (const dependent of commands.filter((saved) => saved.notAccepted?.reason.kind === 'needs' && saved.notAccepted.reason.id === id)) {
    await sendAgain(store, dependent.id, now);
  }
}

/** "Dismiss" from the "Not accepted" list: the command and its file go. */
export async function dismiss(store: OutboxStore, id: string, deleteFile: DeleteFile): Promise<void> {
  const command = (await store.all()).find((saved) => saved.id === id);
  if (command === undefined || waiting(command)) return;
  if (command.file !== undefined) await deleteFile(command.file);
  await store.remove(id);
}

/** A store in memory, for tests and the web QA build's stand-in until IndexedDB (section 14). */
export function memoryStore(initial: readonly QueuedCommand[] = []): OutboxStore & { snapshot(): QueuedCommand[] } {
  const commands = new Map(initial.map((command) => [command.id, command]));
  return {
    all: async () => [...commands.values()].map((command) => ({ ...command })),
    put: async (command) => {
      commands.set(command.id, { ...command });
    },
    remove: async (id) => {
      commands.delete(id);
    },
    snapshot: () => [...commands.values()],
  };
}
