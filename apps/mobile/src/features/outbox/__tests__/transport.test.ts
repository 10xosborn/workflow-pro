import { describe, expect, it } from '@jest/globals';

import { outboxTransport, sendReferencePhoto, type OutboxClient, type RpcAnswer, type UploadAnswer } from '../transport';

const clock = { deviceNow: () => new Date('2026-11-23T09:00:10Z'), uptimeMs: () => Promise.resolve(56_010_000.4) };
const file = () => Promise.resolve(new ArrayBuffer(8));

/** A server that records each call and answers as told. */
function client(rpcAnswers: Record<string, RpcAnswer> = {}, upload: UploadAnswer = { error: null }) {
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  const uploads: { bucket: string; path: string; contentType: string }[] = [];
  const fake: OutboxClient = {
    rpc: (fn, args) => {
      calls.push({ fn, args });
      return Promise.resolve(rpcAnswers[fn] ?? { data: null, error: null });
    },
    upload: (bucket, path, _body, contentType) => {
      uploads.push({ bucket, path, contentType });
      return Promise.resolve(upload);
    },
  };
  return { fake, calls, uploads };
}

describe('the outbox transport', () => {
  it("adds the phone's clock and uptime at upload to a check-in, as it sends", async () => {
    const { fake, calls } = client();
    const result = await outboxTransport(fake, clock, file).checkIn({ p_id: 'ci-1', p_device_at: '2026-11-23T07:05:00Z' });
    expect(result).toEqual({ ok: true });
    expect(calls).toEqual([
      { fn: 'record_check_in', args: { p_id: 'ci-1', p_device_at: '2026-11-23T07:05:00Z', p_device_at_upload: '2026-11-23T09:00:10.000Z', p_uptime_ms_upload: 56_010_000 } },
    ]);
  });

  it('takes a refusal by its code, and tries again after a lost race', async () => {
    const refused = client({ record_check_in: { data: null, error: { code: 'check_in_open' } } });
    expect(await outboxTransport(refused.fake, clock, file).checkIn({ p_id: 'ci-1' })).toEqual({ ok: false, retry: false, code: 'check_in_open' });
    const raced = client({ record_check_out: { data: null, error: { code: '40001' } } });
    expect(await outboxTransport(raced.fake, clock, file).checkOut({ p_id: 'ci-1' })).toEqual({ ok: false, retry: true, code: '40001' });
  });

  it('tries again when the call never gets an answer', async () => {
    const offline: OutboxClient = { rpc: () => Promise.reject(new Error('Network request failed')), upload: () => Promise.reject(new Error('offline')) };
    expect(await outboxTransport(offline, clock, file).checkIn({ p_id: 'ci-1' })).toEqual({ ok: false, retry: true });
    expect(await outboxTransport(offline, clock, file).uploadPhoto('c-1/p-1.jpg', 'file:///p-1.jpg')).toEqual({ ok: false, retry: true });
  });

  it("gives the photo's storage path from begin_photo", async () => {
    const { fake } = client({ begin_photo: { data: [{ id: 'p-1', storage_path: 'c-1/p-1.jpg' }], error: null } });
    expect(await outboxTransport(fake, clock, file).beginPhoto({ p_id: 'p-1' })).toEqual({ ok: true, path: 'c-1/p-1.jpg' });
  });

  it('uploads the photo as a JPEG to site-photos, and counts a file already there as uploaded', async () => {
    const fresh = client();
    expect(await outboxTransport(fresh.fake, clock, file).uploadPhoto('c-1/p-1.jpg', 'file:///p-1.jpg')).toEqual({ ok: true });
    expect(fresh.uploads).toEqual([{ bucket: 'site-photos', path: 'c-1/p-1.jpg', contentType: 'image/jpeg' }]);
    const again = client({}, { error: { status: 400, statusCode: '409' } });
    expect(await outboxTransport(again.fake, clock, file).uploadPhoto('c-1/p-1.jpg', 'file:///p-1.jpg')).toEqual({ ok: true, alreadyExists: true });
  });

  it('gives up on a photo no longer waiting for its file, or whose file has left the phone', async () => {
    const cleared = client({}, { error: { status: 400, statusCode: '403' } });
    expect(await outboxTransport(cleared.fake, clock, file).uploadPhoto('c-1/p-1.jpg', 'file:///p-1.jpg')).toEqual({ ok: false, retry: false, code: 'photo_missing' });
    const gone = client();
    expect(await outboxTransport(gone.fake, clock, () => Promise.reject(new Error('missing'))).uploadPhoto('c-1/p-1.jpg', 'file:///p-1.jpg')).toEqual({
      ok: false,
      retry: false,
      code: 'photo_file_missing',
    });
    expect(gone.uploads).toEqual([]);
  });

  it("completes a photo with its id and the upload's clock and uptime only", async () => {
    const { fake, calls } = client();
    await outboxTransport(fake, clock, file).completePhoto({ p_id: 'p-1', p_check_in_id: 'ci-1', p_bytes: 180000 });
    expect(calls).toEqual([{ fn: 'complete_photo', args: { p_id: 'p-1', p_device_at_upload: '2026-11-23T09:00:10.000Z', p_uptime_ms_upload: 56_010_000 } }]);
  });
});

describe("the site lead's reference photo, sent at once", () => {
  it('begins it with begin_reference_photo, uploads it to the path given, then completes it', async () => {
    const { fake, calls, uploads } = client({ begin_reference_photo: { data: [{ storage_path: 'projects/p/spots/s/ref-1.jpg' }], error: null } });
    const result = await sendReferencePhoto(fake, clock, file, { p_id: 'ref-1', p_spot_id: 's' }, 'file:///photos/ref-1.jpg');
    expect(result).toEqual({ ok: true });
    expect(calls.map((call) => call.fn)).toEqual(['begin_reference_photo', 'complete_photo']);
    expect(calls[1].args).toEqual({ p_id: 'ref-1', p_device_at_upload: '2026-11-23T09:00:10.000Z', p_uptime_ms_upload: 56_010_000 });
    expect(uploads).toEqual([{ bucket: 'site-photos', path: 'projects/p/spots/s/ref-1.jpg', contentType: 'image/jpeg' }]);
  });

  it('stops at a refusal, with its code, and uploads nothing', async () => {
    const { fake, calls, uploads } = client({ begin_reference_photo: { data: null, error: { code: 'spot_reference_waiting' } } });
    expect(await sendReferencePhoto(fake, clock, file, { p_id: 'ref-1' }, 'file:///photos/ref-1.jpg')).toEqual({ ok: false, retry: false, code: 'spot_reference_waiting' });
    expect(calls).toHaveLength(1);
    expect(uploads).toEqual([]);
  });
});
