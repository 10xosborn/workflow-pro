import { describe, expect, it } from '@jest/globals';

import {
  backoffMs,
  dismiss,
  enqueue,
  keepUnsentMs,
  memoryStore,
  notAcceptedFor,
  photoFileMissing,
  runOutbox,
  sendAgain,
  sendResultOf,
  waitingFor,
  type NewCommand,
  type QueuedCommand,
  type SendResult,
  type Transport,
} from '../outbox';

const kofi = 'user-kofi';
const ama = 'user-ama';
const start = Date.parse('2026-11-23T07:05:00Z');
const minute = 60_000;
const hour = 60 * minute;

const checkIn = (id: string, at = start, userId = kofi, contractId = 'contract-1'): NewCommand => ({
  id,
  userId,
  kind: 'check_in',
  contractId,
  createdAt: at,
  args: { p_id: id },
  needs: null,
});
const checkOut = (id: string, checkInId: string, at = start + 8 * hour, userId = kofi, contractId = 'contract-1'): NewCommand => ({
  id,
  userId,
  kind: 'check_out',
  contractId,
  createdAt: at,
  args: { p_id: checkInId, p_command_id: id },
  needs: checkInId,
});
const photo = (id: string, checkInId: string, at = start + hour, userId = kofi, contractId = 'contract-1'): NewCommand => ({
  id,
  userId,
  kind: 'photo',
  contractId,
  createdAt: at,
  args: { p_id: id, p_check_in_id: checkInId },
  needs: checkInId,
  file: `file:///photos/${id}.jpg`,
});

type Answers = Partial<Record<keyof Transport, SendResult | { ok: true; alreadyExists: true }>>;

/** A server that records each call, answering ok unless told otherwise for a call or an id. */
function server(answers: Answers = {}, byId: Record<string, SendResult> = {}) {
  const calls: string[] = [];
  const answer = (name: keyof Transport, id: string) => {
    calls.push(`${name} ${id}`);
    return Promise.resolve(byId[id] ?? answers[name] ?? { ok: true, path: `contract/${id}.jpg` });
  };
  const transport: Transport = {
    checkIn: (args) => answer('checkIn', String(args.p_id)),
    checkOut: (args) => answer('checkOut', String(args.p_command_id)),
    beginPhoto: (args) => answer('beginPhoto', String(args.p_id)),
    uploadPhoto: (path) => answer('uploadPhoto', path),
    completePhoto: (args) => answer('completePhoto', String(args.p_id)),
  } as Transport;
  return { calls, transport };
}

describe('the outbox', () => {
  it('sends check-ins and check-outs first, then photos, a check-in before what needs it', async () => {
    const store = memoryStore();
    await enqueue(store, photo('photo-1', 'ci-1'), start);
    await enqueue(store, checkOut('co-1', 'ci-1'), start);
    await enqueue(store, checkIn('ci-1'), start);
    const { calls, transport } = server();
    const report = await runOutbox(store, transport, kofi, start + minute);
    expect(calls).toEqual(['checkIn ci-1', 'checkOut co-1', 'beginPhoto photo-1', 'uploadPhoto contract/photo-1.jpg', 'completePhoto photo-1']);
    expect(report).toEqual({ sent: 3, waiting: 0, notAccepted: 0 });
  });

  it('holds a photo and a check-out back until their check-in is sent', async () => {
    const store = memoryStore();
    await enqueue(store, checkIn('ci-1'), start);
    await enqueue(store, photo('photo-1', 'ci-1'), start);
    await enqueue(store, checkOut('co-1', 'ci-1'), start);
    const { calls, transport } = server({ checkIn: { ok: false, retry: true } });
    await runOutbox(store, transport, kofi, start + minute);
    expect(calls).toEqual(['checkIn ci-1']);
    expect(waitingFor(await store.all(), kofi).map((command) => command.id)).toEqual(['ci-1', 'photo-1', 'co-1']);
  });

  it('never lets a photo retrying on a weak signal hold a check-in back', async () => {
    const store = memoryStore();
    await enqueue(store, photo('photo-1', 'ci-0', start), start);
    await enqueue(store, checkIn('ci-2', start + 120 * minute), start);
    const { calls, transport } = server({ uploadPhoto: { ok: false, retry: true } });
    await runOutbox(store, transport, kofi, start + 121 * minute);
    expect(calls).toEqual(['checkIn ci-2', 'beginPhoto photo-1', 'uploadPhoto contract/photo-1.jpg']);
    const [left] = waitingFor(await store.all(), kofi);
    expect(left).toMatchObject({ id: 'photo-1', stage: 'upload', path: 'contract/photo-1.jpg', attempts: 1 });
  });

  it('backs off between tries, 5 seconds doubling to at most 15 minutes', async () => {
    expect([1, 2, 3, 4, 10, 20].map(backoffMs)).toEqual([5_000, 10_000, 20_000, 40_000, 900_000, 900_000]);
    const store = memoryStore();
    await enqueue(store, checkIn('ci-1'), start);
    const offline = server({ checkIn: { ok: false, retry: true } });
    await runOutbox(store, offline.transport, kofi, start);
    await runOutbox(store, offline.transport, kofi, start + 4_000);
    expect(offline.calls).toEqual(['checkIn ci-1']);
    const online = server();
    await runOutbox(store, online.transport, kofi, start + 5_000);
    expect(online.calls).toEqual(['checkIn ci-1']);
    expect(await store.all()).toEqual([]);
  });

  it('sends a command whose answer was lost again with the same id', async () => {
    const store = memoryStore();
    await enqueue(store, checkIn('ci-1'), start);
    await runOutbox(store, server({ checkIn: { ok: false, retry: true } }).transport, kofi, start);
    const resend = server();
    await runOutbox(store, resend.transport, kofi, start + 10 * minute);
    expect(resend.calls).toEqual(['checkIn ci-1']);
  });

  it('counts a photo Storage already holds as uploaded, and uploads again only when the file is missing', async () => {
    const store = memoryStore();
    await enqueue(store, photo('photo-1', 'ci-0'), start);
    const landed = server({ uploadPhoto: { ok: true, alreadyExists: true }, completePhoto: { ok: false, retry: true } });
    await runOutbox(store, landed.transport, kofi, start);
    expect((await store.all())[0]).toMatchObject({ stage: 'complete' });
    const missing = server({ completePhoto: { ok: false, retry: true, code: 'photo_object_missing' } });
    await runOutbox(store, missing.transport, kofi, start + 10 * minute);
    expect((await store.all())[0]).toMatchObject({ stage: 'upload' });
    const fine = server();
    await runOutbox(store, fine.transport, kofi, start + 20 * minute);
    expect(fine.calls).toEqual(['uploadPhoto contract/photo-1.jpg', 'completePhoto photo-1']);
    expect(await store.all()).toEqual([]);
  });

  it("lets go of a photo's file once the server has the photo, and keeps it until then", async () => {
    const store = memoryStore();
    await enqueue(store, photo('photo-1', 'ci-0'), start);
    const deleted: string[] = [];
    const deleteFile = async (file: string) => {
      deleted.push(file);
    };
    await runOutbox(store, server({ completePhoto: { ok: false, retry: true } }).transport, kofi, start, { deleteFile });
    expect(deleted).toEqual([]);
    await runOutbox(store, server().transport, kofi, start + 10 * minute, { deleteFile });
    expect(deleted).toEqual(['file:///photos/photo-1.jpg']);
    expect(await store.all()).toEqual([]);
  });

  it('moves a refused command to "Not accepted" with its reason, and what needs it with it', async () => {
    const store = memoryStore();
    await enqueue(store, checkIn('ci-1'), start);
    await enqueue(store, photo('photo-1', 'ci-1'), start);
    await enqueue(store, checkOut('co-1', 'ci-1'), start);
    await runOutbox(store, server({}, { 'ci-1': { ok: false, retry: false, code: 'check_in_open' } }).transport, kofi, start);
    const refused = notAcceptedFor(await store.all(), kofi);
    expect(refused.map((command) => [command.id, command.notAccepted?.reason])).toEqual([
      ['ci-1', { kind: 'refused', code: 'check_in_open' }],
      ['photo-1', { kind: 'needs', id: 'ci-1' }],
      ['co-1', { kind: 'needs', id: 'ci-1' }],
    ]);
    // The photo's file stays until the worker decides.
    expect(refused[1].file).toBe('file:///photos/photo-1.jpg');
  });

  it('moves a command unsent after 14 days to "Not accepted"', async () => {
    const store = memoryStore();
    await enqueue(store, checkIn('ci-1'), start);
    const { calls, transport } = server();
    await runOutbox(store, transport, kofi, start + keepUnsentMs);
    expect(calls).toEqual([]);
    expect(notAcceptedFor(await store.all(), kofi)[0].notAccepted?.reason).toEqual({ kind: 'expired' });
  });

  it('sends one again from "Not accepted", with what was moved for it and 14 more days', async () => {
    const store = memoryStore();
    await enqueue(store, checkIn('ci-1'), start);
    await enqueue(store, photo('photo-1', 'ci-1'), start);
    await runOutbox(store, server({}, { 'ci-1': { ok: false, retry: false, code: 'contract_not_live' } }).transport, kofi, start);
    const later = start + 3 * 24 * 60 * minute;
    await sendAgain(store, 'ci-1', later);
    expect(waitingFor(await store.all(), kofi).map((command) => [command.id, command.expiresAt])).toEqual([
      ['ci-1', later + keepUnsentMs],
      ['photo-1', later + keepUnsentMs],
    ]);
    const { calls, transport } = server();
    await runOutbox(store, transport, kofi, later);
    expect(calls).toEqual(['checkIn ci-1', 'beginPhoto photo-1', 'uploadPhoto contract/photo-1.jpg', 'completePhoto photo-1']);
  });

  it('dismisses one from "Not accepted", deleting its file', async () => {
    const store = memoryStore();
    await enqueue(store, photo('photo-1', 'ci-0'), start);
    await runOutbox(store, server({ beginPhoto: { ok: false, retry: false, code: 'photo_window_closed' } }).transport, kofi, start);
    const deleted: string[] = [];
    await dismiss(store, 'photo-1', async (file) => {
      deleted.push(file);
    });
    expect(deleted).toEqual(['file:///photos/photo-1.jpg']);
    expect(await store.all()).toEqual([]);
  });

  it("sends nothing of another account on the same phone, and counts each account's own", async () => {
    const store = memoryStore();
    await enqueue(store, checkIn('ci-kofi', start, kofi), start);
    await enqueue(store, checkIn('ci-ama', start, ama), start);
    await enqueue(store, photo('photo-ama', 'ci-ama', start, ama), start);
    const { calls, transport } = server();
    await runOutbox(store, transport, kofi, start);
    expect(calls).toEqual(['checkIn ci-kofi']);
    expect(waitingFor(await store.all(), kofi)).toEqual([]);
    expect(waitingFor(await store.all(), ama).map((command) => command.id)).toEqual(['ci-ama', 'photo-ama']);
  });

  it('keeps the first of a command saved twice', async () => {
    const store = memoryStore();
    await enqueue(store, checkIn('ci-1', start), start);
    await enqueue(store, { ...checkIn('ci-1', start + minute), args: { p_id: 'ci-1', changed: true } }, start + minute);
    expect((await store.all()).map((command) => command.args)).toEqual([{ p_id: 'ci-1' }]);
  });
});

describe('a server answer, as the outbox acts on it', () => {
  it('takes a refusal by its code', () => {
    expect(sendResultOf({ code: 'photo_window_closed' })).toEqual({ ok: false, retry: false, code: 'photo_window_closed' });
  });

  it('tries again after a lost race, a sign-out or a missing file', () => {
    for (const code of ['40P01', '40001', 'not_signed_in', 'photo_object_missing']) {
      expect(sendResultOf({ code })).toEqual({ ok: false, retry: true, code });
    }
  });

  it('tries again when there is no code it knows, as with no signal', () => {
    expect(sendResultOf({ code: 'PGRST301' })).toEqual({ ok: false, retry: true });
    expect(sendResultOf({})).toEqual({ ok: false, retry: true });
    expect(sendResultOf(null)).toEqual({ ok: true });
  });
});

describe('the outbox after the review of 24 Nov 2026', () => {
  it('sends check-ins and check-outs strictly in the order they were made', async () => {
    const store = memoryStore();
    await enqueue(store, checkIn('ci-1'), start);
    await enqueue(store, checkOut('co-1', 'ci-1', start + 300 * minute), start + 300 * minute);
    // The check-in goes; the check-out finds no network and waits to try again.
    await runOutbox(store, server({}, { 'co-1': { ok: false, retry: true } }).transport, kofi, start + 300 * minute);
    // An hour later, offline still, the worker checks in again.
    await enqueue(store, checkIn('ci-2', start + 300 * minute + 1000), start + 300 * minute + 1000);
    const early = server();
    await runOutbox(store, early.transport, kofi, start + 300 * minute + 2000);
    // The newer check-in doesn't overtake the check-out, which would have it refused as one already open.
    expect(early.calls).toEqual([]);

    // When the connection comes back, both go, in order.
    const back = server();
    await runOutbox(store, back.transport, kofi, start + 300 * minute + 2000, { retryNow: true });
    expect(back.calls).toEqual(['checkOut co-1', 'checkIn ci-2']);
  });

  it('tries each command once a pass, even when the connection has just come back', async () => {
    const store = memoryStore();
    await enqueue(store, checkIn('ci-1'), start);
    const flaky = server({}, { 'ci-1': { ok: false, retry: true } });
    await runOutbox(store, flaky.transport, kofi, start, { retryNow: true });
    expect(flaky.calls).toEqual(['checkIn ci-1']);
  });

  it('begins a photo again when the server has let it go, rather than giving up on it', async () => {
    const store = memoryStore();
    await enqueue(store, photo('photo-1', 'ci-0'), start);
    await runOutbox(store, server({ uploadPhoto: { ok: false, retry: false, code: 'photo_missing' } }).transport, kofi, start);
    expect(waitingFor(await store.all(), kofi)).toMatchObject([{ id: 'photo-1', stage: 'begin' }]);
    expect(notAcceptedFor(await store.all(), kofi)).toEqual([]);
  });

  it('"Send again" starts a photo from its beginning', async () => {
    const store = memoryStore();
    await enqueue(store, photo('photo-1', 'ci-0'), start);
    await runOutbox(store, server({ completePhoto: { ok: false, retry: false, code: 'capture_invalid' } }).transport, kofi, start);
    expect(notAcceptedFor(await store.all(), kofi)).toMatchObject([{ id: 'photo-1', stage: 'complete' }]);
    await sendAgain(store, 'photo-1', start + minute);
    expect(waitingFor(await store.all(), kofi)).toMatchObject([{ id: 'photo-1', stage: 'begin' }]);
  });
});

describe('the outbox after the second review of 24 Nov 2026', () => {
  it("keeps each contract's order to itself: one contract's check-in waiting to retry holds no other's back", async () => {
    const store = memoryStore();
    await enqueue(store, checkIn('ci-a', start, kofi, 'contract-a'), start);
    await enqueue(store, checkIn('ci-b', start + minute, kofi, 'contract-b'), start + minute);
    const { calls, transport } = server({}, { 'ci-a': { ok: false, retry: true } });
    await runOutbox(store, transport, kofi, start + 2 * minute);
    expect(calls).toEqual(['checkIn ci-a', 'checkIn ci-b']);
  });

  it('"Send again" on a check-out moved with its check-in sends the check-in again too, and nothing stalls', async () => {
    const store = memoryStore();
    await enqueue(store, checkIn('ci-1'), start);
    await enqueue(store, checkOut('co-1', 'ci-1'), start + 8 * hour);
    await runOutbox(store, server({}, { 'ci-1': { ok: false, retry: false, code: 'contract_not_live' } }).transport, kofi, start + 9 * hour);
    expect(notAcceptedFor(await store.all(), kofi).map((command) => command.id)).toEqual(['ci-1', 'co-1']);

    const nextDay = start + 24 * hour;
    await enqueue(store, checkIn('ci-2', nextDay), nextDay);
    await sendAgain(store, 'co-1', nextDay);
    expect(notAcceptedFor(await store.all(), kofi)).toEqual([]);
    const { calls, transport } = server();
    await runOutbox(store, transport, kofi, nextDay);
    expect(calls).toEqual(['checkIn ci-1', 'checkOut co-1', 'checkIn ci-2']);
  });

  it("sends a check-out after its check-in when the phone's clock went back between them", async () => {
    const store = memoryStore();
    await enqueue(store, checkIn('ci-1', start), start);
    // Two hours back, before the check-out is saved: by the clock, it comes before its check-in.
    const back = start - 2 * hour;
    await enqueue(store, checkOut('co-1', 'ci-1', back), back);
    const { calls, transport } = server();
    // The check-in's retry time, by the old clock, is two hours off: no wait is that long, so it goes.
    await runOutbox(store, transport, kofi, back + minute);
    expect(calls).toEqual(['checkIn ci-1', 'checkOut co-1']);
  });

  it('moves a command left waiting on one in "Not accepted" there too, so it holds nothing back', async () => {
    const saved = (command: NewCommand, changes: Partial<QueuedCommand> = {}): QueuedCommand => ({
      ...command,
      seq: command.createdAt,
      expiresAt: command.createdAt + keepUnsentMs,
      attempts: 0,
      nextAttemptAt: command.createdAt,
      ...changes,
    });
    // As "Send again" on the check-out alone left them before this fix.
    const store = memoryStore([
      saved(checkIn('ci-1'), { notAccepted: { reason: { kind: 'refused', code: 'contract_not_live' }, at: start + hour } }),
      saved(checkOut('co-1', 'ci-1')),
    ]);
    await enqueue(store, checkIn('ci-2', start + 24 * hour), start + 24 * hour);
    const { calls, transport } = server();
    await runOutbox(store, transport, kofi, start + 24 * hour);
    expect(calls).toEqual(['checkIn ci-2']);
    expect(notAcceptedFor(await store.all(), kofi).map((command) => [command.id, command.notAccepted?.reason])).toEqual([
      ['ci-1', { kind: 'refused', code: 'contract_not_live' }],
      ['co-1', { kind: 'needs', id: 'ci-1' }],
    ]);
  });

  it('keeps the order of commands saved before they carried their contract', async () => {
    // No contract and no place in the save order: the check-in's contract is only in its arguments.
    const legacy = ({ id, userId, kind, createdAt, needs }: NewCommand, args: Record<string, unknown>): QueuedCommand => ({
      id,
      userId,
      kind,
      createdAt,
      needs,
      args,
      expiresAt: createdAt + keepUnsentMs,
      attempts: 0,
      nextAttemptAt: createdAt,
    });
    const store = memoryStore([
      legacy(checkIn('ci-1'), { p_id: 'ci-1', p_contract_id: 'contract-1' }),
      legacy(checkOut('co-1', 'ci-1'), { p_id: 'ci-1', p_command_id: 'co-1' }),
    ]);
    await enqueue(store, checkIn('ci-2', start + 9 * hour), start + 9 * hour);
    const { calls, transport } = server({}, { 'ci-1': { ok: false, retry: true } });
    await runOutbox(store, transport, kofi, start + 9 * hour);
    // The old check-in finds no signal; its check-out waits for it, and the new check-in for both.
    expect(calls).toEqual(['checkIn ci-1']);
  });

  it('gives up on a photo whose file has gone from the phone, and tries it no more', async () => {
    const store = memoryStore();
    await enqueue(store, photo('photo-1', 'ci-0'), start);
    const { calls, transport } = server({ uploadPhoto: { ok: false, retry: false, code: photoFileMissing } });
    await runOutbox(store, transport, kofi, start);
    expect(notAcceptedFor(await store.all(), kofi)).toMatchObject([{ id: 'photo-1', notAccepted: { reason: { kind: 'file_missing' } } }]);
    await runOutbox(store, transport, kofi, start + 10 * minute, { retryNow: true });
    expect(calls).toEqual(['beginPhoto photo-1', 'uploadPhoto contract/photo-1.jpg']);
  });

  it('waits longer each time a photo has to begin again', async () => {
    const store = memoryStore();
    await enqueue(store, photo('photo-1', 'ci-0'), start);
    const cleared = server({ uploadPhoto: { ok: false, retry: false, code: 'photo_missing' } });
    const waits: number[] = [];
    let now = start;
    for (let pass = 0; pass < 4; pass += 1) {
      await runOutbox(store, cleared.transport, kofi, now);
      const [left] = waitingFor(await store.all(), kofi);
      waits.push(left.nextAttemptAt - now);
      now = left.nextAttemptAt;
    }
    expect(waits).toEqual([5_000, 10_000, 20_000, 40_000]);
  });

  it('stops a pass at its next step once it may not go on, changing nothing more', async () => {
    const store = memoryStore();
    await enqueue(store, checkIn('ci-1'), start);
    await enqueue(store, checkIn('ci-2', start + minute, kofi, 'contract-2'), start + minute);
    let signedIn = true;
    const { calls, transport } = server();
    // The account signs out while the first check-in is on its way.
    const signingOut: Transport = {
      ...transport,
      checkIn: async (args) => {
        const result = await transport.checkIn(args);
        signedIn = false;
        return result;
      },
    };
    const report = await runOutbox(store, signingOut, kofi, start + 2 * minute, { stillValid: () => signedIn });
    expect(calls).toEqual(['checkIn ci-1']);
    // Its answer came too late to change anything: it stays saved, to send again with its id.
    expect(waitingFor(await store.all(), kofi).map((command) => [command.id, command.attempts])).toEqual([
      ['ci-1', 0],
      ['ci-2', 0],
    ]);
    expect(report.sent).toBe(0);
  });
});
