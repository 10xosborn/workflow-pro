// The review panel's decisions waiting out their undo (section 5.9; P3 build sheet, step 8), kept
// apart from the forms that made them. A form that mounts again, as when the queue around it
// refreshes after another decision, finds its decision still counting down and, once sent, its
// answer. Leaving the page doesn't send one early: each goes when its own undo has passed, and the
// page asks before the tab is closed with one still waiting.

/** What a form shows of its decision while it waits: which decision, and the seconds left to undo it. */
export type Countdown = { decision: string; left: number };

type Waiting<P> = { payload: P; decision: string; deadline: number };

export type DecisionQueueOptions<P, R> = {
  /** Sends one decision, answering as the form shows it. */
  send: (payload: P) => Promise<R>;
  /** The answer when sending threw, as with no connection. */
  failed: (error: unknown) => R;
  undoMs: number;
  now?: () => number;
  /** Runs `tick` every quarter second while anything waits or is sending. */
  every?: (tick: () => void, ms: number) => () => void;
};

export type DecisionQueue<P, R> = {
  subscribe(listener: () => void): () => void;
  /** Changes whenever anything a form shows does, for useSyncExternalStore. */
  version(): number;
  /** Waits out the undo, then sends; a decision already waiting under the key is replaced. */
  queue(key: string, payload: P, decision: string): void;
  /** Takes back a decision still waiting. */
  undo(key: string): void;
  countdown(key: string): Countdown | null;
  sending(key: string): boolean;
  /** The answer to the key's last decision, until another is made. */
  result(key: string): R | undefined;
  /** Whether a decision still waits to be sent. */
  waiting(): boolean;
  /** Sends every decision whose undo has passed. */
  flush(): Promise<void>;
};

const defaultEvery = (tick: () => void, ms: number) => {
  const timer = setInterval(tick, ms);
  return () => clearInterval(timer);
};

export function decisionQueue<P, R>({ send, failed, undoMs, now = Date.now, every = defaultEvery }: DecisionQueueOptions<P, R>): DecisionQueue<P, R> {
  const waiting = new Map<string, Waiting<P>>();
  const sending = new Set<string>();
  const results = new Map<string, R>();
  const listeners = new Set<() => void>();
  let version = 0;
  let stop: (() => void) | null = null;

  const changed = () => {
    version += 1;
    for (const listener of listeners) listener();
  };

  async function flush(): Promise<void> {
    const due = [...waiting].filter(([, entry]) => entry.deadline <= now());
    if (due.length > 0) {
      for (const [key] of due) {
        waiting.delete(key);
        sending.add(key);
      }
      changed();
      await Promise.all(
        due.map(async ([key, entry]) => {
          let answer: R;
          try {
            answer = await send(entry.payload);
          } catch (error) {
            answer = failed(error);
          }
          sending.delete(key);
          results.set(key, answer);
        }),
      );
    }
    if (waiting.size === 0 && sending.size === 0 && stop) {
      stop();
      stop = null;
    }
    changed();
  }

  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    version: () => version,
    queue(key, payload, decision) {
      waiting.set(key, { payload, decision, deadline: now() + undoMs });
      results.delete(key);
      // The countdown moves on, and what's due is sent, every quarter second while anything waits.
      stop ??= every(() => void flush(), 250);
      changed();
    },
    undo(key) {
      if (waiting.delete(key)) changed();
    },
    countdown(key) {
      const entry = waiting.get(key);
      return entry ? { decision: entry.decision, left: Math.max(1, Math.ceil((entry.deadline - now()) / 1000)) } : null;
    },
    sending: (key) => sending.has(key),
    result: (key) => results.get(key),
    waiting: () => waiting.size > 0,
    flush,
  };
}
