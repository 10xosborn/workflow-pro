// The review queue's rules for the panel (P3 build sheet, step 8; PLAN.md sections 5.9 and 14;
// CEO-14; DS-20). review_queue() gives each open item; the panel shows one row per crew member and
// offline stretch, and offers one decision for a stretch whose clock checks all passed.

export type QueueCapture = {
  id: string;
  device_at: string;
  received_at: string;
  ghana_date: string;
  accuracy_m?: number | null;
  distance_m?: number | null;
  pin_status?: string | null;
  pin_method?: string | null;
  flags: string[] | null;
  clock_skew_s?: number | null;
  path?: string;
  spot_name?: string | null;
  /** A held check-in's photos, each with its own flags, which the admin sees before deciding. */
  photos?: { id: string; path: string; device_at: string; spot_name: string | null; flags?: string[] }[];
};

export type QueueItem = {
  id: string;
  version: number;
  subject: "check_in" | "photo";
  reasons: string[];
  created_at: string;
  contract_id: string;
  project_id: string;
  project_name: string;
  worker_name: string | null;
  capture: QueueCapture | null;
};

export type Stretch = {
  /**
   * The latest item's id, which keys the stretch on the page: deciding its items from the top, as
   * the page lists them, leaves the key alone, so the forms below keep what's typed in them.
   */
  key: string;
  contractId: string;
  workerName: string | null;
  projectName: string;
  items: QueueItem[];
};

/** Captures received further apart than this belong to different stretches. */
export const stretchGapMs = 30 * 60 * 1000;

/** The reasons that come from the clock checks, which a stretch decision can't wave through. */
export const clockReasons = new Set(["clock_out", "clock_set_back", "fix_time", "future", "online_mismatch", "clock_changed_offline"]);

/**
 * The reasons the queue shows, one per cause: a phone sending at once with a time far from the
 * server's is the same slow or fast clock that "more than 10 minutes out" already names, so with
 * both, only the clock's line shows. Every reason still counts for deciding a stretch.
 */
export function shownReasons(reasons: readonly string[]): string[] {
  return reasons.includes("clock_out") ? reasons.filter((reason) => reason !== "online_mismatch") : [...reasons];
}

/** How long the panel waits, with its Undo, before it sends a decision (section 5.9). */
export const undoWindowMs = 10_000;

const receivedAt = (item: QueueItem) => Date.parse(item.capture?.received_at ?? item.created_at);

/**
 * The queue as stretches: each crew member's items in the order they arrived, split wherever 30
 * minutes passed between one arriving and the next, so the captures a phone sent together after a
 * spell offline sit together.
 */
export function stretchesOf(items: readonly QueueItem[]): Stretch[] {
  const byContract = new Map<string, QueueItem[]>();
  for (const item of items) {
    const list = byContract.get(item.contract_id);
    if (list) list.push(item);
    else byContract.set(item.contract_id, [item]);
  }
  const stretches: Stretch[] = [];
  for (const list of byContract.values()) {
    const sorted = [...list].sort((a, b) => receivedAt(a) - receivedAt(b) || a.id.localeCompare(b.id));
    let current: Stretch | undefined;
    let last = Number.NEGATIVE_INFINITY;
    for (const item of sorted) {
      if (current === undefined || receivedAt(item) - last > stretchGapMs) {
        current = { key: item.id, contractId: item.contract_id, workerName: item.worker_name, projectName: item.project_name, items: [] };
        stretches.push(current);
      }
      current.items.push(item);
      current.key = item.id;
      last = receivedAt(item);
    }
  }
  // The stretches that have waited longest first.
  return stretches.sort((a, b) => receivedAt(a.items[0]) - receivedAt(b.items[0]));
}

/**
 * One decision for a whole stretch: only for two or more items, none held by a clock check, nor
 * carrying a photo whose own clock check failed, which riding with its check-in would wave through.
 */
export function canDecideTogether(stretch: Stretch): boolean {
  return (
    stretch.items.length > 1 &&
    stretch.items.every(
      (item) =>
        item.reasons.every((reason) => !clockReasons.has(reason)) &&
        (item.capture?.photos ?? []).every((photo) => (photo.flags ?? []).every((flag) => !clockReasons.has(flag))),
    )
  );
}

/** The ids and versions the stretch decision sends, as the queue showed them. */
export function stretchPayload(stretch: Stretch): { id: string; version: number }[] {
  return stretch.items.map((item) => ({ id: item.id, version: item.version }));
}

/** The storage paths of the photos the page shows, to sign in one batch. */
export function photoPaths(items: readonly QueueItem[]): string[] {
  const paths = new Set<string>();
  for (const item of items) {
    if (item.capture?.path) paths.add(item.capture.path);
    for (const photo of item.capture?.photos ?? []) paths.add(photo.path);
  }
  return [...paths];
}
