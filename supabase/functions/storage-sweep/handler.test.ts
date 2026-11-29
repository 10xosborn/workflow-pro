import { assertEquals } from 'jsr:@std/assert@1.0.14';

import { batchSize, handleStorageSweep, type Mark, type RemoveResult, type StorageSweepDeps } from './handler.ts';

const marks = (count: number, bucket = 'site-photos'): Mark[] => Array.from({ length: count }, (_, i) => ({ bucket_id: bucket, name: `c-1/p-${i}.jpg` }));

function deps(claimed: Mark[], overrides: Partial<StorageSweepDeps> = {}) {
  const removed: { bucket: string; names: string[] }[] = [];
  const reports: string[] = [];
  const runs: { ok: boolean; counts: Record<string, number>; errorCode?: string }[] = [];
  const logged: string[] = [];
  const background: Promise<unknown>[] = [];
  const all: StorageSweepDeps = {
    redeemToken: (token) => Promise.resolve(token === 'good-token'),
    claim: () => Promise.resolve(claimed),
    remove: (bucket, names) => {
      removed.push({ bucket, names });
      return Promise.resolve<RemoveResult>({ ok: true });
    },
    report: (claimId) => {
      reports.push(claimId);
      return Promise.resolve(claimed.length);
    },
    recordRun: (_startedAt, ok, counts, errorCode) => {
      runs.push({ ok, counts, errorCode });
      return Promise.resolve();
    },
    newClaimId: () => 'claim-1',
    now: () => new Date('2026-11-24T02:49:00Z'),
    log: (event) => {
      logged.push(event);
    },
    waitUntil: (work) => {
      background.push(work);
    },
    ...overrides,
  };
  return { all, removed, reports, runs, logged, settled: () => Promise.all(background) };
}

// The answer, once the work it started after answering has finished too.
async function call(d: ReturnType<typeof deps>, token = 'good-token', method = 'POST') {
  const response = await handleStorageSweep(new Request('http://localhost/storage-sweep', { method, headers: { 'x-dispatch-token': token } }), d.all);
  await d.settled();
  return response;
}

Deno.test('refuses a call without a good single-use token, and claims nothing', async () => {
  let claimed = false;
  const d = deps(marks(1), {
    claim: () => {
      claimed = true;
      return Promise.resolve([]);
    },
  });
  const response = await call(d, 'stale-token');
  assertEquals(response.status, 401);
  assertEquals(claimed, false);
  assertEquals(d.removed, []);
});

Deno.test('takes only POST', async () => {
  const response = await call(deps(marks(1)), 'good-token', 'GET');
  assertEquals(response.status, 405);
});

Deno.test('answers once the marks are claimed, then deletes them, reports and records the run', async () => {
  const d = deps(marks(3));
  const response = await call(d);
  assertEquals(response.status, 202);
  assertEquals(await response.json(), { claimed: 3 });
  assertEquals(d.removed, [{ bucket: 'site-photos', names: ['c-1/p-0.jpg', 'c-1/p-1.jpg', 'c-1/p-2.jpg'] }]);
  assertEquals(d.reports, ['claim-1']);
  assertEquals(d.runs, [{ ok: true, counts: { claimed: 3, batches: 1, failed_batches: 0, deleted: 3 }, errorCode: undefined }]);
});

Deno.test('deletes in batches of at most 1,000, bucket by bucket', async () => {
  const d = deps([...marks(batchSize + 500), ...marks(2, 'contracts')]);
  await call(d);
  assertEquals(
    d.removed.map((call) => [call.bucket, call.names.length]),
    [
      ['site-photos', 1000],
      ['site-photos', 500],
      ['contracts', 2],
    ],
  );
});

Deno.test('a failed batch stays marked: the run says so, and the database decides what is done', async () => {
  let calls = 0;
  const d = deps(marks(batchSize + 1), {
    remove: () => {
      calls += 1;
      return Promise.resolve<RemoveResult>(calls === 1 ? { ok: false, reason: 'storage_error' } : { ok: true });
    },
    report: () => Promise.resolve(1),
  });
  await call(d);
  assertEquals(d.runs, [{ ok: false, counts: { claimed: 1001, batches: 2, failed_batches: 1, deleted: 1 }, errorCode: 'batch_failed' }]);
  assertEquals(d.logged.includes('storage_sweep.batch_failed'), true);
});

Deno.test('a batch that throws counts as failed, and the rest still run', async () => {
  let calls = 0;
  const d = deps(marks(batchSize + 1), {
    remove: () => {
      calls += 1;
      if (calls === 1) throw new Error('network');
      return Promise.resolve<RemoveResult>({ ok: true });
    },
  });
  await call(d);
  assertEquals(calls, 2);
  assertEquals(d.runs[0].counts.failed_batches, 1);
});

Deno.test('when the database is unavailable, it answers 503 and records why', async () => {
  const d = deps([], { claim: () => Promise.reject(new Error('down')) });
  const response = await call(d);
  assertEquals(response.status, 503);
  assertEquals(d.runs, [{ ok: false, counts: { claimed: 0, batches: 0, failed_batches: 0, deleted: 0 }, errorCode: 'database_unavailable' }]);
});

Deno.test('a report that fails leaves the claim to lapse, and the run records it', async () => {
  const d = deps(marks(2), { report: () => Promise.reject(new Error('down')) });
  await call(d);
  assertEquals(d.runs[0].ok, false);
  assertEquals(d.runs[0].errorCode, 'report_failed');
});

Deno.test('with nothing claimed, it deletes nothing and still records the run', async () => {
  const d = deps([]);
  await call(d);
  assertEquals(d.removed, []);
  assertEquals(d.runs, [{ ok: true, counts: { claimed: 0, batches: 0, failed_batches: 0, deleted: 0 }, errorCode: undefined }]);
});
