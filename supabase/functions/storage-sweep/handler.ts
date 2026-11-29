import type { Log } from '../_shared/log.ts';

// storage-sweep (PLAN.md sections 6 and 7; ENG-8): deletes the files the jobs marked for deletion,
// through the Storage API, the only way Supabase allows. The every-15-minutes job calls it with a
// single-use token; it claims the marks with a lease, answers, then deletes each bucket's files in
// batches of up to 1,000 and reports, and the database counts a mark done only once Storage no
// longer holds its file. A batch that fails stays marked for the next run. Copying new files to the
// second store comes with the owner's choice of store (D-BACKUP).
export type Mark = { bucket_id: string; name: string };

export type RemoveResult = { ok: true } | { ok: false; reason: string };

export type StorageSweepDeps = {
  redeemToken: (token: string) => Promise<boolean>;
  claim: (claimId: string) => Promise<Mark[]>;
  remove: (bucket: string, names: string[]) => Promise<RemoveResult>;
  /** Answers how many claimed marks are done: their files are gone. */
  report: (claimId: string) => Promise<number>;
  recordRun: (startedAt: Date, ok: boolean, counts: Record<string, number>, errorCode?: string) => Promise<void>;
  newClaimId: () => string;
  now: () => Date;
  log: Log;
  /** Keeps the function running for work it goes on with after answering (EdgeRuntime.waitUntil). */
  waitUntil: (work: Promise<unknown>) => void;
};

/** The Storage API removes up to 1,000 files a call. */
export const batchSize = 1000;

async function sweep(marks: Mark[], claimId: string, startedAt: Date, deps: StorageSweepDeps): Promise<void> {
  const counts = { claimed: marks.length, batches: 0, failed_batches: 0, deleted: 0 };
  const byBucket = new Map<string, string[]>();
  for (const mark of marks) {
    const names = byBucket.get(mark.bucket_id);
    if (names) names.push(mark.name);
    else byBucket.set(mark.bucket_id, [mark.name]);
  }

  for (const [bucket, names] of byBucket) {
    for (let start = 0; start < names.length; start += batchSize) {
      counts.batches += 1;
      let result: RemoveResult;
      try {
        result = await deps.remove(bucket, names.slice(start, start + batchSize));
      } catch {
        result = { ok: false, reason: 'internal' };
      }
      if (!result.ok) {
        counts.failed_batches += 1;
        deps.log('storage_sweep.batch_failed', { reason: result.reason });
      }
    }
  }

  let errorCode: string | undefined = counts.failed_batches > 0 ? 'batch_failed' : undefined;
  try {
    counts.deleted = await deps.report(claimId);
  } catch {
    // The claim lapses in 2 minutes and the next run reports what's gone.
    errorCode = 'report_failed';
    deps.log('storage_sweep.unreported', { code: 'database_unavailable' });
  }
  try {
    await deps.recordRun(startedAt, errorCode === undefined, counts, errorCode);
  } catch {
    deps.log('storage_sweep.unrecorded', { code: 'database_unavailable' });
  }
  deps.log('storage_sweep.done', { code: `deleted_${counts.deleted}` });
}

export async function handleStorageSweep(request: Request, deps: StorageSweepDeps): Promise<Response> {
  if (request.method !== 'POST') return Response.json({ code: 'method_not_allowed' }, { status: 405 });
  const token = request.headers.get('x-dispatch-token') ?? '';
  if (!(await deps.redeemToken(token))) {
    deps.log('storage_sweep.refused', { code: 'token_invalid' });
    return Response.json({ code: 'token_invalid' }, { status: 401 });
  }

  const startedAt = deps.now();
  const claimId = deps.newClaimId();
  let marks: Mark[];
  try {
    marks = await deps.claim(claimId);
  } catch {
    deps.log('storage_sweep.failed', { code: 'database_unavailable' });
    await deps.recordRun(startedAt, false, { claimed: 0, batches: 0, failed_batches: 0, deleted: 0 }, 'database_unavailable').catch(() => {});
    return Response.json({ code: 'database_unavailable' }, { status: 503 });
  }
  // Section 6, Explicit timeouts: the scheduler's call gives up after 10 seconds, so the function
  // answers once the marks are claimed and deletes after answering.
  deps.waitUntil(sweep(marks, claimId, startedAt, deps));
  return Response.json({ claimed: marks.length }, { status: 202 });
}
